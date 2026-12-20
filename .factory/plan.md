# Plan: Honor Stand v1

spec: .factory/spec.md (approved 2026-12-20)
delivery: one PR (`build/v1`), one commit per slice.

| #   | Slice                                                                                                                                                                                                            | Done when                                               |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1   | Scaffold (Next.js, Prism, CI, secret scan), Postgres layer with migrations (PGlite in tests), services: stands + owner keys, products, invoices, sales log, rate limits, payment links, label sheets, sign rules | unit tests for every rule, including cross-stand access |
| 2   | Owner app: start a stand + owner card, sign in on another device, products, payments, sales log with Received / Not received, CSV, settings                                                                      | e2e owner flow                                          |
| 3   | Buyer app: stand page, cart, in-page label scanner, checkout → invoice page with payment links, I paid / cancel                                                                                                  | e2e buyer flow, cross-device                            |
| 4   | Printing: label sheets (presets + custom, start position, nudge, copies) and the sign (title line, tagline, footer, logo, colors, sizes, table tent)                                                             | preview dimensions checked; screenshots                 |
| 5   | Ship: rutledge.json, README with setup, release workflow, evidence (screenshots 390/1280, contrast)                                                                                                              | all checks green                                        |

Human steps after merge: Vercel project + Neon (Marketplace) for DATABASE_URL, domain honorstand.rutledgelogic.com, topic rutledge-free.
