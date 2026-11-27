# Local keypairs

JSON keypairs in this directory are gitignored and must never be committed.

`tethran_escrow-keypair.json` is the upgrade-authority / program keypair for
program id `2hjCkuL2dt6S5xSjPUNqKEx35gBovK7v6JPfmrdxuC9p`. Keep a local copy
and, before deploy, copy it into the build output:

```bash
mkdir -p target/deploy
cp keys/tethran_escrow-keypair.json target/deploy/tethran_escrow-keypair.json
anchor deploy --provider.cluster devnet
```

If you do not have that file, `anchor deploy` will generate a new program id.
Update `declare_id!` in the program, `VITE_PROGRAM_ID`, and the README to match.

`demo-client.json`, `demo-provider.json` and `demo-arbiter.json` are created by `npm run demo:init` for Demo Mode. Never commit them.
