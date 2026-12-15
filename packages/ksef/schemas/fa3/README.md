# FA(3) schema, pinned

Copied from the Ministry of Finance documentation repository
https://github.com/CIRFMF/ksef-docs (MIT), commit 5e35900ad2a5aff16fd82a6ed63b87a92c15f38a (2026-12-07),
`faktury/schemy/FA/schemat_FA(3)_v1-0E.xsd` and `faktury/schemy/FA/bazowe/*.xsd`.

One change: the import of `StrukturyDanych_v10-0E.xsd` in `schemat_FA3_v1-0E.xsd` points at the local
copy instead of `http://crd.gov.pl/...`, so validation works offline. Update all four files together.
