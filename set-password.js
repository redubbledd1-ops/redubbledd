#!/usr/bin/env node
// Maakt/overschrijft .admin-auth met een gebruikersnaam en een scrypt-hash.
// Gebruik (in de map waar server.js draait):   node set-password.js
// Het wachtwoord wordt niet getoond en komt nergens in de shell-history.
// Herstart daarna de server niet nodig: .admin-auth wordt bij elke login gelezen.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

function ask(question, hidden) {
    return new Promise((resolve) => {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
        if (hidden) {
            rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
        }
        rl.question(question, (answer) => {
            rl.close();
            if (hidden) process.stdout.write('\n');
            resolve(answer);
        });
    });
}

(async () => {
    const user = (await ask('Gebruikersnaam: ', false)).trim();
    const pass = await ask('Nieuw wachtwoord (min. 12 tekens): ', true);
    const again = await ask('Herhaal wachtwoord: ', true);

    if (!user) { console.error('Gebruikersnaam is leeg.'); process.exit(1); }
    if (pass.length < 12) { console.error('Wachtwoord is te kort (min. 12 tekens).'); process.exit(1); }
    if (pass !== again) { console.error('Wachtwoorden komen niet overeen.'); process.exit(1); }

    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(pass, salt, 64);
    const file = path.join(__dirname, '.admin-auth');
    fs.writeFileSync(file, JSON.stringify({
        user,
        hash: `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`
    }, null, 2), { mode: 0o600 });
    console.log('Opgeslagen in ' + file);
})();
