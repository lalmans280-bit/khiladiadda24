function buildDepositUpiUrl(depositUpiId, depositAmount, payeeName) {
  const params = new URLSearchParams({
    pa: depositUpiId,
    pn: payeeName,
    am: String(depositAmount),
    cu: 'INR'
  });
  return `upi://pay?${params}`;
}

module.exports = { buildDepositUpiUrl };
