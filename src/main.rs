#[tokio::main]
async fn main() -> std::io::Result<()> {
    let address = std::env::var("IDEOLOGICLE_ADDR").unwrap_or_else(|_| "127.0.0.1:3000".into());
    let listener = tokio::net::TcpListener::bind(address).await?;
    println!(
        "Ideologicle is running at http://{}",
        listener.local_addr()?
    );
    axum::serve(listener, ideologicle::router()).await
}
