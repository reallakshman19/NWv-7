# Insight producer official-reference intake

Draft, local publisher preview only. The normal producer, public Insight
ranking, Main ranking, production acquisition, freshness policy, and
incident-similarity gate are not changed.

## Reproduce through the real publisher

Use copies of the pinned data store, sections snapshot, and publication
output. Keep the original reader directory and five capture files in
separate folders. Pass the existing private pinned-reader options plus:

    --cnie-episode-publication 0
    --cnie-shadow-output /tmp/official-intake-result.json
    --cnie-exact-attachment-audit 1
    --cnie-official-intake-capture /tmp/captured-sources/manifest.json

The final option is invalid without a private pinned replay and an
independently supplied manifest digest. The five-capture manifest used in
the source fixture supplies local files, public canonical URLs, actual
observation timestamps and exact SHA256 hashes. Symlink/directory escape,
changed bytes, future observations, duplicate source URLs, and oversized
capture files are rejected. Only the prospective Azure source parser is
connected; this is not a generic production acquisition job.

## Exact result

Reader: 9df5ef2, 106 existing briefings, 10 normal ranked cards, manifest
SHA256 66e45c490df54cf7c0d801b04ca4a777d8deec69ecc14ae4e3391df2a076e578.
Frozen reference: 2026-12-17 18:01:38.649 UTC. The separate private intake
reference is 18:58:38.131 UTC, with all five public source versions first
captured for this test after the frozen cutoff. No evidence was dated
back into the archived edition.

- Empty incoming intake authority → one official incident record parsed
  → one independently supported authority → one later scoped report
  → one exact attachment → one **unranked private preview card**.
- Same issuer but conflicting DNS incident, no existing seed, only one
  reporting origin, and an as-of cutoff before capture each yielded zero.
- The attached source is GeekWire's later Azure Storage follow-up. Proof
  origins, URLs and exact source digests are retained. It cannot vote,
  connect distinct incidents, or assign itself an editorial rank.
- Normal ranked story IDs, archive briefing custody and Main order stayed
  unchanged. The reader still has six Asansol cards. No Asansol authority was
  constructed or synthesized; the required evidence is not available in
  the frozen corpus. Nothing was published.

See INSIGHT_PUBLISHER_OFFICIAL_INTAKE_RECEIPT.json for the sanitized receipt.
73 targeted tests passed. Next, validate contemporaneous capture plus a
claim-level independent origin on the PIB/Chinakuri corpus, keeping the
different PIB document IDs and downstream response roles separate.
