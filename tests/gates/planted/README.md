# Planted values

Every value in this folder is made up. Each gate reads its own planted files first, and it fails when it misses a value there.

- `pii-value-unlisted.txt` holds an address on a domain that the allowlist leaves out.
- `pii-value-listed.txt` holds an address that only the test list in `pii-list.txt` names.
- `terms-value.txt` holds the test phrase that `terms-list.txt` names.
- `secret.txt` holds a made-up key for the secret scan.

When a gate reads the repository, it skips its planted values in its own files here.
