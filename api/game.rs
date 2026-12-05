use tower::Layer;
use vercel_runtime::{Error, axum::VercelLayer};

#[tokio::main]
async fn main() -> Result<(), Error> {
    let app = VercelLayer::new().layer(ideologicle::router());
    vercel_runtime::run(app).await
}
