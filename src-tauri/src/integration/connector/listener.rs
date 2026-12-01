//! Signal socket release separately from Axum's in-flight request draining.

use std::{io, net::SocketAddr};
use tokio::{
    net::{TcpListener, TcpStream},
    sync::oneshot,
};

pub(super) struct ReleasingListener {
    listener: Option<TcpListener>,
    released: Option<oneshot::Sender<()>>,
}

impl ReleasingListener {
    pub(super) fn new(listener: TcpListener) -> (Self, oneshot::Receiver<()>) {
        let (tx, rx) = oneshot::channel();
        (
            Self {
                listener: Some(listener),
                released: Some(tx),
            },
            rx,
        )
    }
}

impl axum::serve::Listener for ReleasingListener {
    type Io = TcpStream;
    type Addr = SocketAddr;

    async fn accept(&mut self) -> (Self::Io, Self::Addr) {
        // Keep Axum's own accept-error retry policy.
        axum::serve::Listener::accept(self.listener.as_mut().expect("live listener")).await
    }

    fn local_addr(&self) -> io::Result<Self::Addr> {
        self.listener.as_ref().expect("live listener").local_addr()
    }
}

impl Drop for ReleasingListener {
    fn drop(&mut self) {
        // Notify only after releasing the actual socket, not before field drops.
        drop(self.listener.take());
        if let Some(tx) = self.released.take() {
            let _ = tx.send(());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{routing::get, Router};
    use std::{sync::Arc, time::Duration};
    use tokio::{
        io::{AsyncReadExt, AsyncWriteExt},
        sync::Notify,
    };

    #[tokio::test]
    async fn release_before_serving_allows_rebinding() {
        let socket = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = socket.local_addr().unwrap();
        let (listener, released) = ReleasingListener::new(socket);
        drop(listener);
        released.await.unwrap();
        let _replacement = TcpListener::bind(addr).await.unwrap();
    }

    #[tokio::test]
    async fn shutdown_releases_listener_without_aborting_in_flight_request() {
        tokio::time::timeout(Duration::from_secs(10), async {
            let socket = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let addr = socket.local_addr().unwrap();
            let (listener, released) = ReleasingListener::new(socket);
            let entered = Arc::new(Notify::new());
            let finish = Arc::new(Notify::new());
            let app = Router::new().route(
                "/",
                get({
                    let entered = Arc::clone(&entered);
                    let finish = Arc::clone(&finish);
                    move || {
                        let entered = Arc::clone(&entered);
                        let finish = Arc::clone(&finish);
                        async move {
                            entered.notify_one();
                            finish.notified().await;
                            "saved"
                        }
                    }
                }),
            );
            let (shutdown, stopped) = oneshot::channel();
            let server = tokio::spawn(async move {
                axum::serve(listener, app)
                    .with_graceful_shutdown(async {
                        let _ = stopped.await;
                    })
                    .await
                    .unwrap();
            });
            let mut client = TcpStream::connect(addr).await.unwrap();
            client
                .write_all(b"GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
                .await
                .unwrap();
            entered.notified().await;
            shutdown.send(()).unwrap();
            released.await.unwrap();
            let _replacement = TcpListener::bind(addr).await.unwrap();
            assert!(!server.is_finished(), "request must still be draining");
            finish.notify_one();
            let mut response = String::new();
            client.read_to_string(&mut response).await.unwrap();
            assert!(response.starts_with("HTTP/1.1 200"), "{response}");
            assert!(response.ends_with("saved"), "{response}");
            server.await.unwrap();
        })
        .await
        .expect("shutdown must release the listener before draining requests");
    }
}
