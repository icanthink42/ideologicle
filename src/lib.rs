use axum::{
    Json, Router,
    extract::{Path, State},
    http::{StatusCode, header},
    response::Html,
    routing::{get, post},
};
use chrono::{NaiveDate, NaiveTime, Utc};
use chrono_tz::America::Los_Angeles;
use include_dir::{Dir, include_dir};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    collections::{BTreeSet, HashSet},
    sync::{Arc, LazyLock},
};

const ORIGINAL_POLITICAL_POOL: usize = 75;
const PRE_REMOVAL_POOL: usize = 88;
const MODERN_MOVEMENTS_POOL: usize = 80;
const LIMIT: usize = 6;
const ROOT: &str = "politics";

#[derive(Deserialize)]
struct Entry {
    id: String,
    name: String,
    parent: String,
    aliases: Vec<String>,
    start: i32,
    end: i32,
    period: String,
    places: Vec<String>,
    regions: Vec<String>,
    summary: String,
    description: String,
    extremism: Extremism,
    methods: Vec<String>,
    goals: Vec<String>,
    roots: Vec<String>,
    image: ImageCredit,
    source: String,
    #[serde(default)]
    tags: Vec<String>,
}

#[derive(Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
enum Extremism {
    Endorses,
    Renounces,
    Unspecified,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImageCredit {
    caption: String,
    credit: String,
    license: String,
    source: String,
    #[serde(default)]
    license_url: String,
}

static IMAGES: Dir = include_dir!("$CARGO_MANIFEST_DIR/static/images");

async fn image(
    Path(filename): Path<String>,
) -> Result<impl axum::response::IntoResponse, StatusCode> {
    let file = IMAGES.get_file(filename).ok_or(StatusCode::NOT_FOUND)?;
    Ok((
        [
            (header::CONTENT_TYPE, "image/webp"),
            (header::CACHE_CONTROL, "public, max-age=86400"),
        ],
        file.contents(),
    ))
}

struct Catalog(Vec<Entry>);

impl Catalog {
    fn find(&self, id: &str) -> Option<&Entry> {
        self.0.iter().find(|e| e.id == id)
    }

    fn path<'a>(&'a self, entry: &'a Entry) -> Vec<&'a str> {
        let mut path = vec![entry.id.as_str()];
        let mut parent = entry.parent.as_str();
        while parent != ROOT {
            path.push(parent);
            parent = &self.find(parent).expect("catalog parent").parent;
        }
        path.push(ROOT);
        path.reverse();
        path
    }

    fn load() -> Self {
        let mut catalog = Self(
            serde_json::from_str(include_str!("../data/catalog.json"))
                .expect("political ideology catalog"),
        );
        // Resolve once from the unmodified catalog so file order never affects inheritance.
        let roots_by_entry: Vec<_> = catalog
            .0
            .iter()
            .map(|entry| {
                let mut roots = entry.roots.clone();
                let mut parent = entry.parent.as_str();
                let mut visited = HashSet::new();
                while parent != ROOT {
                    assert!(visited.insert(parent), "cycle at {parent}");
                    let ancestor = catalog.find(parent).expect("catalog parent");
                    for root in &ancestor.roots {
                        if !roots.contains(root) {
                            roots.push(root.clone());
                        }
                    }
                    parent = &ancestor.parent;
                }
                roots
            })
            .collect();
        for (entry, roots) in catalog.0.iter_mut().zip(roots_by_entry) {
            entry.roots = roots;
        }
        catalog
    }
}

#[derive(Deserialize)]
#[serde(tag = "mode", rename_all = "lowercase")]
enum Puzzle {
    Daily {
        date: NaiveDate,
    },
    Endless {
        seed: u32,
        round: u32,
        pool: Option<usize>,
    },
}

#[derive(Deserialize)]
struct Play {
    puzzle: Puzzle,
    guesses: Vec<String>,
}

// A deterministic Fisher–Yates deck. Consecutive rounds within a deck visit each entry once.
fn card(count: usize, turn: u64, seed: u64) -> usize {
    let mut deck: Vec<_> = (0..count).collect();
    let mut state = seed ^ (turn / count as u64).wrapping_mul(0x9e3779b97f4a7c15);
    for i in (1..count).rev() {
        state = state
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        deck.swap(i, ((state >> 32) % (i as u64 + 1)) as usize);
    }
    deck[(turn % count as u64) as usize]
}

fn daily_card(date: NaiveDate, count: usize) -> usize {
    card(count, date.to_epoch_days() as u64, 0x1de01091)
}

fn calendar() -> (NaiveDate, i64) {
    let date = Utc::now().with_timezone(&Los_Angeles).date_naive();
    let reset = date
        .succ_opt()
        .unwrap()
        .and_time(NaiveTime::MIN)
        .and_local_timezone(Los_Angeles)
        .single()
        .unwrap();
    (date, reset.timestamp_millis())
}

async fn setup(State(catalog): State<Arc<Catalog>>) -> Json<Value> {
    let (date, reset) = calendar();
    let entries: Vec<_> = catalog
        .0
        .iter()
        .map(|e| {
            json!({
                "id": e.id, "name": e.name, "parent": e.parent, "aliases": e.aliases,
                "description": e.description, "image": e.image, "source": e.source
            })
        })
        .collect();
    let mut periods: Vec<_> = catalog
        .0
        .iter()
        .map(|entry| (entry.start, entry.end))
        .collect();
    periods.sort_unstable();
    periods.dedup();
    let values = |field: fn(&Entry) -> &[String]| -> BTreeSet<&str> {
        catalog
            .0
            .iter()
            .flat_map(field)
            .map(String::as_str)
            .collect()
    };
    let options = json!({
        "methods": values(|e| &e.methods), "goals": values(|e| &e.goals),
        "roots": values(|e| &e.roots), "places": values(|e| &e.places),
        "regions": values(|e| &e.regions)
    });
    Json(
        json!({"date":date.to_string(), "resetsAt":reset, "limit":LIMIT, "entries":entries, "periods":periods, "clueOptions":options}),
    )
}

fn trait_clue(guess: &[String], answer: &[String]) -> Value {
    let shared: Vec<_> = guess.iter().filter(|tag| answer.contains(tag)).collect();
    json!({"guess": guess, "shared": shared})
}

fn clue(catalog: &Catalog, guess: &Entry, answer: &Entry) -> Value {
    let g = catalog.path(guess);
    let a = catalog.path(answer);
    let in_common = g.iter().zip(&a).take_while(|(x, y)| x == y).count();
    let relation = if guess.id == answer.id {
        "exact"
    } else if in_common == g.len() {
        "narrower"
    } else if in_common == a.len() {
        "broader"
    } else {
        "neighbor"
    };
    // Only confirm a path the player actually guessed.
    let confirmed = match relation {
        "narrower" | "exact" => &g[..],
        _ => &g[..1],
    };
    let excluded = matches!(relation, "neighbor" | "broader").then_some(guess.id.as_str());
    let time = if guess.end < answer.start {
        "later"
    } else if guess.start > answer.end {
        "earlier"
    } else {
        "overlap"
    };
    let shared_place = guess.places.iter().any(|p| answer.places.contains(p));
    let shared_region = guess.regions.iter().any(|r| answer.regions.contains(r));
    let mut tags = Vec::new();
    for tag in &guess.tags {
        if a.contains(&tag.as_str()) || answer.tags.contains(tag) {
            tags.push(tag.as_str());
        }
    }
    for tag in &answer.tags {
        if g.contains(&tag.as_str()) && !tags.contains(&tag.as_str()) {
            tags.push(tag);
        }
    }
    let roots = (!guess.roots.is_empty() && !answer.roots.is_empty())
        .then(|| trait_clue(&guess.roots, &answer.roots));
    json!({"id":guess.id, "roots":roots, "relation":relation, "confirmed":confirmed, "excluded":excluded,
           "period":guess.period, "years":[guess.start, guess.end], "time":time, "places":guess.places, "sharedTags":tags,
           "extremism":guess.extremism, "extremismMatch":guess.extremism == answer.extremism,
           "method":trait_clue(&guess.methods, &answer.methods), "goal":trait_clue(&guess.goals, &answer.goals),
           "origin":if shared_place {"place"} else if shared_region {"region"} else {"different"}})
}

type PlayError = (StatusCode, &'static str);

async fn play(
    State(catalog): State<Arc<Catalog>>,
    Json(play): Json<Play>,
) -> Result<Json<Value>, PlayError> {
    let index = match play.puzzle {
        Puzzle::Daily { date } => {
            if date != calendar().0 {
                return Err((StatusCode::CONFLICT, "A new daily puzzle is ready."));
            }
            // Switch daily decks at the next Pacific reset after the catalog expansion.
            let count = if date <= NaiveDate::from_ymd_opt(2026, 12, 4).unwrap() {
                ORIGINAL_POLITICAL_POOL
            } else if date == NaiveDate::from_ymd_opt(2026, 12, 5).unwrap() {
                MODERN_MOVEMENTS_POOL
            } else {
                catalog.0.len()
            };
            daily_card(date, count)
        }
        Puzzle::Endless { seed, round, pool } => {
            let count = pool.unwrap_or(catalog.0.len());
            if ![
                catalog.0.len(),
                ORIGINAL_POLITICAL_POOL,
                MODERN_MOVEMENTS_POOL,
                PRE_REMOVAL_POOL,
            ]
            .contains(&count)
            {
                return Err((StatusCode::BAD_REQUEST, "Unknown puzzle pool."));
            }
            let dealt = card(count, round.into(), seed.into());
            // Old saves keep their dealt answer unless it was the retired final card.
            if count == PRE_REMOVAL_POOL && dealt == PRE_REMOVAL_POOL - 1 {
                card(PRE_REMOVAL_POOL - 1, round.into(), seed.into())
            } else {
                dealt
            }
        }
    };
    let answer = &catalog.0[index];
    if play.guesses.len() > LIMIT {
        return Err((StatusCode::BAD_REQUEST, "This round has six guesses."));
    }
    let mut seen = HashSet::new();
    let mut rows = Vec::new();
    for id in play.guesses {
        if seen.contains(answer.id.as_str()) || !seen.insert(id.clone()) {
            return Err((StatusCode::BAD_REQUEST, "Invalid guess history."));
        }
        let entry = catalog.find(&id).ok_or((
            StatusCode::BAD_REQUEST,
            "Choose an ideology from the catalog.",
        ))?;
        rows.push(clue(&catalog, entry, answer));
    }
    let won = seen.contains(&answer.id);
    let reveal = (won || rows.len() == LIMIT).then(|| json!({
        "id":answer.id, "period":answer.period, "places":answer.places, "summary":answer.summary,
        "source":answer.source, "extremism":answer.extremism, "roots":answer.roots
    }));
    Ok(Json(json!({"rows":rows,"won":won,"answer":reveal})))
}

pub fn router() -> Router {
    static CATALOG: LazyLock<Arc<Catalog>> = LazyLock::new(|| Arc::new(Catalog::load()));
    Router::new()
        .route(
            "/",
            get(|| async { Html(include_str!("../static/index.html")) }),
        )
        .route(
            "/style.css",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/css")],
                    include_str!("../static/style.css"),
                )
            }),
        )
        .route(
            "/game.js",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "text/javascript")],
                    include_str!("../static/game.js"),
                )
            }),
        )
        .route(
            "/clue-icons.svg",
            get(|| async {
                (
                    [(header::CONTENT_TYPE, "image/svg+xml")],
                    include_str!("../static/clue-icons.svg"),
                )
            }),
        )
        .route("/images/{filename}", get(image))
        .route(
            "/api/puzzle",
            get(setup).layer(axum::middleware::map_response(no_store)),
        )
        .route(
            "/api/play",
            post(play).layer(axum::middleware::map_response(no_store)),
        )
        .with_state(CATALOG.clone())
}

async fn no_store(mut response: axum::response::Response) -> axum::response::Response {
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_ideology_reaches_the_political_root_and_has_valid_clues() {
        let catalog = Catalog::load();
        let ids: HashSet<_> = catalog.0.iter().map(|e| &e.id).collect();
        assert_eq!(ids.len(), catalog.0.len());
        for node in &catalog.0 {
            let mut seen = HashSet::new();
            let mut current = node;
            while current.parent != ROOT {
                assert!(seen.insert(&current.id), "cycle at {}", current.id);
                current = catalog.find(&current.parent).expect("known parent");
            }
            assert!(node.start <= node.end && !node.places.is_empty() && !node.regions.is_empty());
            assert!(node.tags.iter().all(|tag| catalog.find(tag).is_some()));
            assert!(
                IMAGES.get_file(format!("{}.webp", node.id)).is_some(),
                "missing image for {}",
                node.id
            );
            assert!(
                !node.image.caption.is_empty()
                    && !node.image.credit.is_empty()
                    && !node.image.license.is_empty()
            );
        }
    }

    #[test]
    fn ancestor_sibling_and_cross_branch_guesses() {
        let catalog = Catalog::load();
        let compare = |g, a| clue(&catalog, catalog.find(g).unwrap(), catalog.find(a).unwrap());
        assert_eq!(
            compare("democracy", "direct-democracy")["roots"]["shared"],
            json!(["Classical antiquity"])
        );
        assert_eq!(
            compare("representative-democracy", "democracy")["roots"],
            json!({"guess":["Enlightenment", "Classical antiquity"], "shared":["Classical antiquity"]})
        );
        assert_eq!(
            compare("neo-nazism", "fascism")["roots"]["shared"],
            json!(["Romanticism"])
        );
        assert_eq!(
            compare("fabianism", "leninism")["roots"]["shared"],
            json!(["Industrial Revolution"])
        );
        let reform = compare("fabianism", "social-democracy");
        assert_eq!(reform["method"]["shared"], json!(["Legislation"]));
        assert_eq!(reform["goal"]["shared"], json!(["Economic equality"]));
        assert_eq!(
            compare("fabianism", "satyagraha")["method"]["shared"],
            json!([])
        );
        let broad = compare("maoism", "marxism");
        assert_eq!(broad["relation"], "broader");
        assert_eq!(broad["confirmed"], json!([ROOT]));
        assert_eq!(compare("socialism", "maoism")["relation"], "narrower");
        let sibling = compare("stalinism", "maoism");
        assert_eq!(sibling["confirmed"], json!([ROOT]));
        let family_miss = compare("socialism", "liberalism");
        assert_eq!(family_miss["excluded"], "socialism");
        let leaf_miss = compare("maoism", "liberalism");
        assert_eq!(leaf_miss["excluded"], "maoism");
        assert_eq!(leaf_miss["confirmed"], sibling["confirmed"]);
        assert_eq!(sibling["excluded"], "stalinism");
        assert_eq!(sibling["time"], "later");
        assert_eq!(compare("maoism", "stalinism")["time"], "earlier");
        assert_eq!(compare("maoism", "maoism")["time"], "overlap");
        assert_eq!(compare("nazism", "maoism")["extremismMatch"], true);
        assert_eq!(compare("satyagraha", "maoism")["extremismMatch"], false);
        assert_eq!(compare("satyagraha", "maoism")["extremism"], "renounces");
        assert_eq!(compare("liberalism", "liberalism")["extremismMatch"], true);
        let cross = compare("liberal-feminism", "classical-liberalism");
        assert_eq!(cross["confirmed"], json!([ROOT]));
        assert_eq!(cross["excluded"], "liberal-feminism");
        assert_eq!(cross["origin"], "place");
        assert_eq!(cross["sharedTags"], json!(["liberalism"]));
    }

    #[test]
    fn deck_visits_every_answer_once_per_cycle() {
        let count = Catalog::load().0.len();
        for cycle in 0..4 {
            let deck: HashSet<_> = (0..count)
                .map(|n| card(count, (cycle * count + n) as u64, 17))
                .collect();
            assert_eq!(deck.len(), count);
        }
    }
}
