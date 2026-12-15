// `npm run rollback`: put main (the version before v2) back on the live site.
// Same as running:  gh workflow run deploy.yml --ref main
// Your data stays: the old app opens the upgraded database as it is, including
// workouts logged with v2 (tested), and v2's extra data waits for v2 to return.
import { execSync } from 'node:child_process';

execSync('gh workflow run deploy.yml --ref main', { stdio: 'inherit' });
console.log('\nRolling back the live site to main (about 2 minutes). Watch it with:  gh run watch');
console.log('Then open Jim; it offers the update back to the previous version.');
