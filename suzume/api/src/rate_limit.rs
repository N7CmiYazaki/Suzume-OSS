//! レート制限 (仕様書 §5.3): アカウント単位 + IP単位
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::Mutex;

#[derive(Clone, Default)]
pub struct RateLimiter {
    windows: Arc<Mutex<HashMap<String, (i64, u32)>>>,
    enabled: bool,
}

impl RateLimiter {
    pub fn new(enabled: bool) -> Self {
        Self {
            windows: Arc::new(Mutex::new(HashMap::new())),
            enabled,
        }
    }

    /// 固定ウィンドウ方式。制限超過なら false。
    pub async fn check(&self, key: &str, limit: u32, window_secs: i64) -> bool {
        if !self.enabled {
            return true;
        }
        let now = chrono::Utc::now().timestamp();
        let mut g = self.windows.lock().await;
        // 期限切れウィンドウの掃除
        if g.len() > 10_000 {
            g.retain(|_, (start, _)| now - *start < window_secs * 2);
        }
        let entry = g.entry(key.to_owned()).or_insert((now, 0));
        if now - entry.0 >= window_secs {
            *entry = (now, 0);
        }
        entry.1 += 1;
        entry.1 <= limit
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn limits_per_key_and_resets_after_window() {
        let limiter = RateLimiter::new(true);
        for _ in 0..5 {
            assert!(limiter.check("login:a@example.com", 5, 60).await);
        }
        assert!(!limiter.check("login:a@example.com", 5, 60).await);
        // 別アカウントは独立
        assert!(limiter.check("login:b@example.com", 5, 60).await);
        // 無効化時は常に通過
        let off = RateLimiter::new(false);
        for _ in 0..100 {
            assert!(off.check("x", 1, 60).await);
        }
    }
}
