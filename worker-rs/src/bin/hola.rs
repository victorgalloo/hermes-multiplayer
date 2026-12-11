//! «Hola» con Strands contra Bedrock: una llamada a Claude y una al modelo abierto; imprime los tokens del SDK.
use strands::Agent;
use strands::models::bedrock::BedrockModel;

#[tokio::main]
async fn main() -> strands::Result<()> {
    let ids: Vec<String> = std::env::args().skip(1).collect();
    for id in ids {
        let extra: Option<serde_json::Value> = std::env::var("HOLA_EXTRA").ok().and_then(|x| serde_json::from_str(&x).ok());
        let model = BedrockModel::builder().model_id(id.as_str()).region("us-east-1").max_tokens(500).maybe_additional_request_fields(extra).build();
        let mut agent = Agent::builder().model(model).system_prompt("Responde en una frase corta.").printer(false).build()?;
        let herramientas: Vec<String> = agent.tools().iter().map(|t| t.name().to_owned()).collect();
        let t0 = std::time::Instant::now();
        match agent.invoke("Di hola a Hermes Multiplayer en español.").await {
            Ok(r) => {
                let u = r.metrics().map(|m| m.accumulated_usage).unwrap_or_default();
                println!("{id}: ok {} ms · entrada {} · salida {} · herramientas {:?} · «{}»",
                    t0.elapsed().as_millis(), u.input_tokens, u.output_tokens, herramientas, r.to_string().trim());
            }
            Err(e) => println!("{id}: ERROR {e}"),
        }
        agent.shutdown().await?;
    }
    Ok(())
}
