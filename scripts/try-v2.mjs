// `npm run try:v2`: put this branch (feature/jim-v2) on the live site for a
// trial, without merging it into main. The workflow tests, builds with the
// usual base path (/workout-tracker/) and publishes. Undo with `npm run rollback`.
import { execSync } from 'node:child_process';

const sh = (cmd) => execSync(cmd, { stdio: 'inherit' });
sh('git push origin feature/jim-v2');
sh('gh workflow run deploy.yml --ref feature/jim-v2');
console.log('\nDeploying feature/jim-v2 to the live site (about 2 minutes). Watch it with:  gh run watch');
console.log('Then open Jim; it offers the update. Back up first (Settings, Export JSON backup).');
