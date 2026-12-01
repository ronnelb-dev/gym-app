# ADR 0002: Use the selected exercise library with license controls

- **Status:** Accepted for specification; release review required
- **Date:** 2026-12-01

## Context

The product needs a substantial exercise illustration catalog that can be bundled for offline use. The selected repository provides 302 exercises and three illustration frames per exercise. Its code is MIT-licensed while visual artwork is CC BY-SA 4.0, including Everkinetic-derived poses.

## Decision

Specify the repository as the initial catalog source. Preserve source identifiers and asset attribution, ship license notices, and do not modify artwork without preserving applicable share-alike terms. Keep an alternate-source path if distribution review finds the terms incompatible with the product.

## Consequences

- Attribution UI and bundled notices are launch requirements.
- Artwork license must not be conflated with the package code license.
- A release-time legal/licensing review must assess redistribution and any modified assets.
- Catalog updates need provenance and license metadata.

## Revisit when

The catalog changes, artwork is transformed, the distribution model changes, or the intended attribution/share-alike handling cannot be met.
