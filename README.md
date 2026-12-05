# Ideologicle

Guess a political ideology in six tries. The catalog includes 87 playable political ideologies. Enter a name or alias, select a search result, or click a tree bar to open a historical image and profile. Press Guess to submit. Previous guesses can be reopened from the history.

Run `cargo run` and open <http://127.0.0.1:3000>. Set `IDEOLOGICLE_ADDR` to change the address. Run `cargo test` for catalog and scoring checks.

Like [Aerospacle](https://github.com/icanthink42/aerospacle), the game uses Rust, Axum and Tokio with a plain HTML, CSS and JavaScript frontend. The server embeds the catalog and client assets. The Vercel entry point in `api/game.rs` serves the same router.

## Vercel deployment

Import the project repository into Vercel. Use the repository root as the Root Directory, select **Other** as the Framework Preset, and leave the build, install, and output overrides at their defaults. Vercel builds the Rust function from source using the checked-in Cargo manifest and lockfile. The game requires no application environment variables.

For a CLI preview from this directory, run `npx vercel deploy` and select the Ideologicle project or create a new project named `ideologicle`. The preview should serve the game at `/` and return the catalog at `/api/puzzle`.

## Rounds and clues

Daily uses the Pacific calendar date and changes at midnight, including across daylight saving transitions. Endless deals each entry once per shuffled deck. Each mode saves its round in browser local storage.

The Political ideologies root is for navigation. Every family and movement beneath it can be an answer. A tree clue tells you to go broader, go deeper, or switch branches. A switch rules out the guessed subtree and its ancestors as answers. Sibling branches stay in play. Emergence compares inclusive historical date ranges. Origin compares the places and regions where movements emerged. Extremism compares each movement’s position on using political violence to achieve its aims. The three catalog values are `endorses`, `renounces`, and `unspecified`. Use the last when positions vary or the entry has no explicit stance. Each submitted guess shows its category and whether the answer shares it.

## Catalog

Edit `data/catalog.json` to update entries. The tree uses one primary parent per entry for scoring. Tags can record additional connections. The Roots clue compares each entry’s formative historical currents, including intellectual movements such as Romanticism and transformations such as the Industrial Revolution. Contemporary dates alone do not establish an influence. List direct influences in the catalog. The game adds roots from every ancestor along the primary tree path, counting each influence once. A comparison is unclear if either entry has no direct or inherited roots. Write the preview description around the movement’s ideas. Reserve founding details for the reveal summary. Period labels and reveal descriptions identify the milestone used for movements that developed gradually. Entries link to historical references. Each entry’s image is embedded from `static/images/{id}.webp`. Its caption, credit, source, and license are recorded in the catalog.

Keep IDs and catalog order stable because the shuffled decks depend on them. Politics-only rounds use a separate browser save key. The “Hide eliminated” preference carries over.
