//! Mémoïsation de [`vetsim_core::evaluate`].
//!
//! L'évaluation d'un patient (état stationnaire : baroréflexe, orifice dynamique, couplages de
//! décompensation) est une fonction pure de ses paramètres et coûte de quelques dizaines de
//! millisecondes à plus d'une seconde. Or l'application demande à la suite l'état, les signaux,
//! le son, le cœur 3D et l'échographie du même patient : sans mémoire, chaque opération refait
//! le même calcul. Les dernières évaluations sont donc gardées, indexées par les bits de tous
//! les paramètres ; une évaluation relue est identique au bit près à une évaluation recalculée.
//!
//! La mémoire est locale au fil d'exécution (pas de verrou, compatible wasm32) et bornée en
//! nombre d'entrées et en taille (les séries battement par battement d'une arythmie pèsent
//! plus d'un mégaoctet).

use std::cell::RefCell;
use std::collections::VecDeque;
use vetsim_core::{Error, Evaluation, Params};

/// Nombre maximal d'évaluations gardées.
const MAX_ENTRIES: usize = 32;
/// Taille maximale gardée, en flottants (8 octets) : 16 Mo.
const MAX_FLOATS: usize = 2_000_000;

/// Issue mémorisée : patient vivant, ou décès mécanistique avec la dernière passe viable.
/// Les autres erreurs (entrée invalide) ne sont pas gardées.
#[derive(Debug)]
enum Outcome {
    Alive(Evaluation),
    Dead {
        cause: &'static str,
        last: Option<Evaluation>,
    },
}

#[derive(Debug)]
struct Entry {
    key: Vec<u64>,
    outcome: Outcome,
    floats: usize,
}

thread_local! {
    /// Entrées de la plus récemment utilisée à la plus ancienne.
    static CACHE: RefCell<VecDeque<Entry>> = const { RefCell::new(VecDeque::new()) };
}

/// Clé : bits de tous les paramètres, dans l'ordre de [`Params::NAMES`] (`to_vec` est engendré
/// par la même macro que la structure : aucun champ ne peut manquer).
fn key_of(p: &Params) -> Vec<u64> {
    p.to_vec().into_iter().map(|(_, v)| v.to_bits()).collect()
}

/// Taille approximative d'une évaluation (séries du dernier battement ou de la fenêtre).
fn floats_of(e: &Evaluation) -> usize {
    256 + 19 * e.hemo.waveforms.t.len() + 16 * e.beats.len()
}

fn replay(o: &Outcome) -> Result<Evaluation, Error> {
    match o {
        Outcome::Alive(e) => Ok(e.clone()),
        Outcome::Dead { cause, last } => Err(Error::NonViable {
            cause,
            last: last.clone().map(Box::new),
        }),
    }
}

/// Comme [`vetsim_core::evaluate`], en relisant une évaluation déjà faite pour des paramètres
/// identiques au bit près.
pub(crate) fn evaluate(p: &Params) -> Result<Evaluation, Error> {
    let key = key_of(p);
    let hit = CACHE.with(|c| {
        let mut c = c.borrow_mut();
        let i = c.iter().position(|e| e.key == key)?;
        let e = c.remove(i)?;
        let out = replay(&e.outcome);
        c.push_front(e);
        Some(out)
    });
    if let Some(out) = hit {
        return out;
    }
    let (outcome, result) = match vetsim_core::evaluate(p) {
        Ok(e) => (Outcome::Alive(e.clone()), Ok(e)),
        Err(Error::NonViable { cause, last }) => {
            let kept = last.as_deref().cloned();
            (
                Outcome::Dead { cause, last: kept },
                Err(Error::NonViable { cause, last }),
            )
        }
        Err(e) => return Err(e),
    };
    let floats = match &outcome {
        Outcome::Alive(e) => floats_of(e),
        Outcome::Dead { last, .. } => last.as_ref().map_or(256, floats_of),
    };
    if floats <= MAX_FLOATS {
        CACHE.with(|c| {
            let mut c = c.borrow_mut();
            c.push_front(Entry {
                key,
                outcome,
                floats,
            });
            let mut total: usize = c.iter().map(|e| e.floats).sum();
            while c.len() > MAX_ENTRIES || total > MAX_FLOATS {
                match c.pop_back() {
                    Some(old) => total -= old.floats,
                    None => break,
                }
            }
        });
    }
    result
}

#[cfg(test)]
pub(crate) fn len() -> usize {
    CACHE.with(|c| c.borrow().len())
}

#[cfg(test)]
mod tests {
    use super::*;
    use vetsim_core::{Patient, PatientModule};

    fn healthy(bw: f64) -> Params {
        let text = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../modules/healthy_dog.json"
        ))
        .expect("module sain");
        let pm = PatientModule::from_json(&text, "healthy_dog.json").expect("module valide");
        Patient::healthy(&pm, bw).expect("patient").params
    }

    #[test]
    fn replayed_evaluation_is_identical() {
        let p = healthy(20.0);
        let direct = vetsim_core::evaluate(&p).expect("viable");
        let n0 = len();
        let first = evaluate(&p).expect("viable");
        assert_eq!(len(), n0 + 1);
        let second = evaluate(&p).expect("viable");
        assert_eq!(len(), n0 + 1, "seconde lecture : pas de nouvelle entrée");
        assert_eq!(first, direct);
        assert_eq!(second, direct);
        // un seul bit de différence : autre entrée
        let mut q = p.clone();
        q.r_sys = f64::from_bits(q.r_sys.to_bits() + 1);
        assert_eq!(
            evaluate(&q).expect("viable"),
            vetsim_core::evaluate(&q).expect("viable")
        );
        assert_eq!(len(), n0 + 2);
    }

    #[test]
    fn death_is_replayed_with_its_last_viable_pass() {
        let mut p = healthy(20.0);
        p.bvf = 0.3; // hémorragie massive : pas d'état stationnaire viable
        let direct = vetsim_core::evaluate(&p);
        let (first, second) = (evaluate(&p), evaluate(&p));
        match (direct, first, second) {
            (
                Err(Error::NonViable {
                    cause: c0,
                    last: l0,
                }),
                Err(Error::NonViable {
                    cause: c1,
                    last: l1,
                }),
                Err(Error::NonViable {
                    cause: c2,
                    last: l2,
                }),
            ) => {
                assert_eq!((c0, &l0), (c1, &l1));
                assert_eq!((c0, &l0), (c2, &l2));
            }
            other => panic!("décès attendu aux trois évaluations : {other:?}"),
        }
    }

    #[test]
    fn memory_is_bounded() {
        let p = healthy(20.0);
        for i in 0..(MAX_ENTRIES + 4) {
            let mut q = p.clone();
            q.hr += i as f64;
            let _ = evaluate(&q);
        }
        assert!(len() <= MAX_ENTRIES);
    }
}
