const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const loginPage = fs.readFileSync(path.join(__dirname, '..', 'public', 'login.html'), 'utf8');

test('login page submits an optional referral ID and explains its commission', () => {
  assert.match(loginPage, /id="referralCode"/);
  assert.match(loginPage, /JSON\.stringify\(\{ phone, referralCode, loginMode \}\)/);
  assert.match(loginPage, /approved deposit amount aur completed game ki entry amount ka 3% commission milega/);
});

test('OTP login saves the referral ID and links it to an existing player', () => {
  assert.match(server, /await saveOtpRecord\(phone, otp, \{ referralCode \}\)/);
  assert.match(server, /user = await linkUserToReferrer\(user, referralCode\)/);
  assert.match(server, /async function linkUserToReferrer\(user, referralCode\)/);
});
