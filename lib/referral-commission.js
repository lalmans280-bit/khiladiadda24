const REFERRAL_COMMISSION_PERCENT = 3;
const REFERRAL_COMMISSION_RATE = REFERRAL_COMMISSION_PERCENT / 100;

function calculateReferralCommission(entryAmount) {
  return entryAmount * REFERRAL_COMMISSION_RATE;
}

module.exports = {
  REFERRAL_COMMISSION_PERCENT,
  calculateReferralCommission
};
