//! How the adapters end, once the shell has: what each still holds let go in order, within bounds.

use super::{Adapters, client};

impl Adapters {
    /// Once the shell has ended: flushes client connections, closes open terminals and drains
    /// background tasks so PTY process groups and harness-group files clean up before runtime
    /// shutdown (S3, S6, D3), then closes the store.
    pub async fn flush(&mut self) {
        client::flush(self.clients.values_mut(), &mut self.connections).await;
        self.terminals.close_all();
        self.voice.close().await;
        self.tasks.abort_all();
        drop(
            tokio::time::timeout(std::time::Duration::from_secs(2), async {
                while self.tasks.join_next().await.is_some() {}
            })
            .await,
        );
        self.groups.close().await;
        self.store.close().await;
    }
}
