//! Calculs indépendants répartis sur les cœurs de la machine (cohortes, Monte-Carlo).
//!
//! Chaque élément est calculé par une fonction de son seul indice (sa graine en dérive) : le
//! résultat ne dépend ni du nombre de fils ni de l'ordre d'exécution, et il est rendu dans
//! l'ordre des indices. La sortie est donc identique au bit près à celle d'une boucle
//! séquentielle. Sur wasm32 (pas de fils d'exécution), la boucle est séquentielle.

/// `(0..n).map(f)`, réparti sur les cœurs disponibles ; résultats dans l'ordre des indices.
#[cfg(not(target_family = "wasm"))]
pub fn par_map<T, F>(n: usize, f: F) -> Vec<T>
where
    T: Send,
    F: Fn(usize) -> T + Sync,
{
    use std::sync::atomic::{AtomicUsize, Ordering};
    let workers = std::thread::available_parallelism()
        .map_or(1, |w| w.get())
        .min(n);
    if workers <= 1 {
        return (0..n).map(f).collect();
    }
    let next = AtomicUsize::new(0);
    let (f, next) = (&f, &next);
    let mut parts: Vec<Vec<(usize, T)>> = std::thread::scope(|s| {
        let handles: Vec<_> = (0..workers)
            .map(|_| {
                s.spawn(move || {
                    let mut done = Vec::new();
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        if i >= n {
                            break done;
                        }
                        done.push((i, f(i)));
                    }
                })
            })
            .collect();
        handles
            .into_iter()
            .map(|h| match h.join() {
                Ok(done) => done,
                // une panique d'un calcul reste une panique de l'appelant, comme en séquentiel
                Err(payload) => std::panic::resume_unwind(payload),
            })
            .collect()
    });
    let mut slots: Vec<Option<T>> = (0..n).map(|_| None).collect();
    for (i, v) in parts.drain(..).flatten() {
        slots[i] = Some(v);
    }
    slots
        .into_iter()
        .map(|v| v.expect("chaque indice est calculé une fois"))
        .collect()
}

/// `(0..n).map(f)` (wasm32 : séquentiel).
#[cfg(target_family = "wasm")]
pub fn par_map<T, F>(n: usize, f: F) -> Vec<T>
where
    T: Send,
    F: Fn(usize) -> T + Sync,
{
    (0..n).map(f).collect()
}

#[cfg(test)]
mod tests {
    use super::par_map;

    #[test]
    fn results_are_in_index_order() {
        let seq: Vec<u64> = (0..1000u64).map(|i| i * i + 1).collect();
        assert_eq!(par_map(1000, |i| (i as u64) * (i as u64) + 1), seq);
        assert_eq!(par_map(0, |i| i), Vec::<usize>::new());
        assert_eq!(par_map(1, |i| i + 5), vec![5]);
    }
}
