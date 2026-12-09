(() => {
  const app = window.matchApp;
  if (!app) return;
  const { api, el, notify, refresh } = app;
  const announceEnteredAmount = (input, type) => {
    let timer;
    input.addEventListener('input', () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const amount = Number(input.value);
        if (input.value.trim() && Number.isFinite(amount) && amount > 0) {
          app.announceWalletAmount?.(type, amount);
        }
      }, 900);
    });
  };
  const form = el('withdrawForm');
  if (!form) return;

  function addField(name, labelText, options = {}) {
    const wrapper = document.createElement('div');
    wrapper.className = 'field';
    const label = document.createElement('label');
    label.htmlFor = name;
    label.textContent = labelText;
    const input = document.createElement('input');
    input.id = name;
    input.name = name;
    input.type = options.type || 'text';
    input.required = true;
    input.autocomplete = options.autocomplete || 'off';
    input.maxLength = options.maxLength || 80;
    if (options.inputMode) input.inputMode = options.inputMode;
    if (options.pattern) input.pattern = options.pattern;
    if (options.placeholder) input.placeholder = options.placeholder;
    wrapper.append(label, input);
    return wrapper;
  }

  const amountField = form.querySelector('[name="amount"]')?.closest('.field');
  const upiField = form.querySelector('[name="upiId"]')?.closest('.field');
  if (!amountField || !upiField) return;
  const winningsNote = document.createElement('p');
  winningsNote.id = 'withdrawableWinnings';
  winningsNote.className = 'muted';
  form.before(winningsNote);
  const refreshWinningsNote = () => api('/api/wallet/summary').then(data => {
    winningsNote.textContent = `Withdrawable game winnings: ₹${Number(data.availableWinnings || 0).toLocaleString('en-IN')}. Deposits and bonuses cannot be withdrawn.`;
  }).catch(() => {
    winningsNote.textContent = 'Only game winnings are withdrawable.';
  });
  refreshWinningsNote();
  document.querySelectorAll('[data-view="wallet"]').forEach(button => button.addEventListener('click', refreshWinningsNote));
  const withdrawalAmount = form.elements.amount;
  withdrawalAmount.min = '500';
  withdrawalAmount.step = '100';
  announceEnteredAmount(withdrawalAmount, 'withdrawal');
  const payoutMethodField = document.createElement('div');
  payoutMethodField.className = 'field';
  const payoutMethodLabel = document.createElement('label');
  payoutMethodLabel.htmlFor = 'payoutMethod';
  payoutMethodLabel.textContent = 'Withdrawal method';
  const payoutMethodSelect = document.createElement('select');
  payoutMethodSelect.id = 'payoutMethod';
  payoutMethodSelect.name = 'payoutMethod';
  payoutMethodSelect.required = true;
  [['BANK', 'Bank account'], ['UPI', 'UPI ID'], ['QR', 'UPI QR']].forEach(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    payoutMethodSelect.append(option);
  });
  payoutMethodField.append(payoutMethodLabel, payoutMethodSelect);
  amountField.after(payoutMethodField);

  const accountHolderField = addField('accountHolderName', 'Account holder name', { autocomplete: 'name', maxLength: 80 });
  const accountNumberField = addField('accountNumber', 'Bank account number', { inputMode: 'numeric', maxLength: 18, pattern: '[0-9]{9,18}' });
  const ifscField = addField('ifscCode', 'Bank IFSC code', { maxLength: 11, pattern: '[A-Za-z]{4}0[A-Za-z0-9]{6}', placeholder: 'ABCD0123456' });
  form.insertBefore(accountHolderField, upiField);
  form.insertBefore(accountNumberField, upiField);
  form.insertBefore(ifscField, upiField);

  const upiInput = form.elements.upiId;
  const qrField = document.createElement('div');
  qrField.className = 'field';
  const qrLabel = document.createElement('label');
  qrLabel.htmlFor = 'payoutQr';
  qrLabel.textContent = 'UPI QR image';
  const qrInput = document.createElement('input');
  qrInput.id = 'payoutQr';
  qrInput.name = 'payoutQr';
  qrInput.type = 'file';
  qrInput.accept = 'image/jpeg,image/png,image/webp';
  const qrHelp = document.createElement('small');
  qrHelp.className = 'muted';
  qrHelp.textContent = 'JPG, PNG ya WebP; maximum 5 MB.';
  qrField.append(qrLabel, qrInput, qrHelp);
  upiField.after(qrField);

  const updatePayoutFields = () => {
    const method = payoutMethodSelect.value;
    [
      [accountHolderField, method === 'BANK'],
      [accountNumberField, method === 'BANK'],
      [ifscField, method === 'BANK'],
      [upiField, method === 'UPI'],
      [qrField, method === 'QR']
    ].forEach(([field, active]) => {
      const input = field.querySelector('input');
      field.hidden = !active;
      input.required = active;
      input.disabled = !active;
    });
  };
  payoutMethodSelect.addEventListener('change', updatePayoutFields);
  updatePayoutFields();

  const description = form.closest('.panel')?.querySelector('p.muted');
  if (description) description.textContent = '₹500 minimum; ₹100 ke steps mein (₹500, ₹600, ₹700...). Withdraw ke liye approved KYC zaroori hai.';
  const battleDescription = document.querySelector('#view-battles .panel p.muted');
  if (battleDescription) battleDescription.textContent = 'Minimum entry ₹100 aur wallet balance mein poori entry honi chahiye. Ludo Classic Ludo King app mein khelein; host room code share karega.';

  document.addEventListener('click', event => {
    const joinButton = event.target.closest('[data-join]');
    if (joinButton) {
      app.playAlertTone?.();
      const amountText = joinButton.closest('.match')?.querySelector('.amount')?.textContent || '';
      window.pendingEntryAmount = Number(amountText.replace(/[^0-9]/g, '')) || 100;
    }
  }, true);
  document.addEventListener('submit', event => {
    if (event.target.id === 'createForm') window.pendingEntryAmount = Number(el('entryAmount').value) || 100;
  }, true);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!form.reportValidity()) return;
    const amount = Number(form.elements.amount.value);
    if (!Number.isInteger(amount) || amount < 500 || amount % 100 !== 0) {
      notify('Withdrawal ₹500 se shuru hoti hai aur ₹100 ke steps mein request karein.', true);
      return;
    }

    try {
      const payoutMethod = payoutMethodSelect.value;
      let body;
      if (payoutMethod === 'BANK') {
        body = {
          amount,
          payoutMethod,
          accountHolderName: form.elements.accountHolderName.value.trim(),
          accountNumber: form.elements.accountNumber.value.trim(),
          ifscCode: form.elements.ifscCode.value.trim().toUpperCase()
        };
      } else if (payoutMethod === 'UPI') {
        body = { amount, payoutMethod, upiId: upiInput.value.trim() };
      } else {
        body = new FormData();
        body.set('amount', String(amount));
        body.set('payoutMethod', payoutMethod);
        body.set('payoutQr', qrInput.files[0]);
      }
      const result = await api('/api/wallet/withdraw', {
        method: 'POST',
        body
      });
      form.reset();
      updatePayoutFields();
      notify(result.message);
      await refresh();
    } catch (error) {
      notify(error.message || 'Withdrawal request submit nahi hui.', true);
    }
  }, true);

  const qrForm = el('qrForm');
  const qrArea = el('qrArea');
  const amountInput = el('depositAmount');
  if (!qrForm || !qrArea || !amountInput) return;
  announceEnteredAmount(amountInput, 'deposit');
  const entryAmountInput = el('entryAmount');
  let lastAnnouncedEntryAmount = '';
  let entryAmountVoiceTimer;
  const announceCurrentEntryAmount = () => {
    if (!entryAmountInput?.value.trim() || !entryAmountInput.validity.valid) return;
    const amount = Number(entryAmountInput.value);
    if (!Number.isFinite(amount) || amount <= 0 || String(amount) === lastAnnouncedEntryAmount) return;
    if (app.announceBattleEntryAmount?.(amount)) lastAnnouncedEntryAmount = String(amount);
  };
  if (entryAmountInput) {
    entryAmountInput.addEventListener('input', () => {
      window.clearTimeout(entryAmountVoiceTimer);
      entryAmountVoiceTimer = window.setTimeout(announceCurrentEntryAmount, 450);
    });
    entryAmountInput.addEventListener('change', () => {
      window.clearTimeout(entryAmountVoiceTimer);
      announceCurrentEntryAmount();
    });
    document.addEventListener('submit', event => {
      if (event.target.id === 'createForm') announceCurrentEntryAmount();
    }, true);
  }

  const qrButton = qrForm.querySelector('button[type="submit"]');
  if (qrButton) qrButton.textContent = 'Deposit · Show QR';
  const depositQrInflight = new Map();
  let activeQrRequest = null;
  let activeQrAmount = null;
  let qrSubmissionId = 0;
  const qrButtonLabel = qrButton?.textContent || '';
  qrForm.addEventListener('submit', async event => {
    event.preventDefault();
    const submissionId = ++qrSubmissionId;
    const amount = Number(amountInput.value);
    if (activeQrRequest && activeQrAmount !== amount) {
      activeQrRequest.abort();
      depositQrInflight.delete(String(activeQrAmount));
      activeQrRequest = null;
      activeQrAmount = null;
    }
    if (!Number.isInteger(amount) || amount < 100 || amount > 1000000) {
      notify('Deposit minimum ₹100 hai.', true);
      qrButton.textContent = qrButtonLabel;
      return;
    }

    qrButton.textContent = 'QR ban raha hai...';
    try {
      const requestKey = String(amount);
      let request = depositQrInflight.get(requestKey);
      if (!request) {
        if (activeQrRequest) activeQrRequest.abort();
        const controller = new AbortController();
        activeQrRequest = controller;
        activeQrAmount = amount;
        request = api(`/api/wallet/generate-qr?amount=${encodeURIComponent(amount)}`, { signal: controller.signal })
          .finally(() => {
            if (depositQrInflight.get(requestKey) === request) depositQrInflight.delete(requestKey);
            if (activeQrRequest === controller) {
              activeQrRequest = null;
              activeQrAmount = null;
            }
          });
        depositQrInflight.set(requestKey, request);
      }
      const data = await request;

      const upiUrl = typeof data.upiUrl === 'string' ? data.upiUrl.trim() : '';
      const hasUpiLink = /^upi:\/\/pay\?/i.test(upiUrl);
      qrArea.dataset.upiUrl = hasUpiLink ? upiUrl : '';
      const openUpi = document.createElement('a');
      openUpi.className = 'btn green';
      openUpi.href = upiUrl;
      openUpi.textContent = 'Mobile par UPI app kholein';
      const qrImage = document.createElement('img');
      qrImage.className = 'qr';
      qrImage.src = data.qrImage;
      qrImage.alt = 'UPI payment QR';
      const note = document.createElement('p');
      note.className = 'muted';
      note.textContent = data.qrMode === 'IMAGE'
        ? 'Uploaded QR scan karne ke baad payment app mein payee aur amount verify karein. Balance approval ke baad credit hoga.'
        : 'UPI app na khule to QR code ko doosre phone se scan karein. Balance approval ke baad credit hoga.';
      qrArea.replaceChildren(...(hasUpiLink ? [openUpi, qrImage, note] : [qrImage, note]));
      el('depositForm').hidden = false;
      el('depositForm').dataset.amount = amount;
      notify(hasUpiLink ? 'Payment options ready hain.' : 'QR ready hai. Ise kisi doosre phone se scan karein.');
    } catch (error) {
      if (error.name !== 'AbortError') notify(error.message || 'QR generate nahi hua.', true);
    } finally {
      if (submissionId === qrSubmissionId) qrButton.textContent = qrButtonLabel;
    }
  });
  let autoQrTimer;
  let autoQrAmount = '';
  const scheduleAutoQr = () => {
    window.clearTimeout(autoQrTimer);
    const amount = Number(amountInput.value);
    if (!Number.isInteger(amount) || amount < 100) {
      autoQrAmount = '';
      return;
    }
    const amountKey = String(amount);
    if (amountKey === autoQrAmount) return;
    autoQrTimer = window.setTimeout(() => {
      if (Number(amountInput.value) !== amount) return;
      autoQrAmount = amountKey;
      qrForm.requestSubmit(qrButton);
    }, 120);
  };
  amountInput.addEventListener('input', scheduleAutoQr);
  amountInput.addEventListener('change', scheduleAutoQr);
  const dialogStyle = document.createElement('style');
  dialogStyle.textContent = '.deposit-qr-dialog{width:min(380px,calc(100vw - 32px));padding:20px;border:1px solid #69744c;border-radius:14px;color:#f2f5ef;background:#18232b;text-align:center;box-shadow:0 20px 70px #000a}.deposit-qr-dialog::backdrop{background:#05090dcc;backdrop-filter:blur(4px)}.deposit-qr-dialog img{display:block;width:min(260px,100%);aspect-ratio:1;object-fit:contain;margin:16px auto;padding:10px;border-radius:8px;background:white}.deposit-qr-dialog p{color:#a8b2b0}.deposit-qr-actions{display:grid;gap:8px}.deposit-qr-actions .btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:44px;margin:0;text-decoration:none}';
  document.head.append(dialogStyle);
  const qrDialog = document.createElement('dialog');
  qrDialog.className = 'deposit-qr-dialog';
  qrDialog.innerHTML = '<h2>Deposit payment</h2><p id="depositQrAmount"></p><img id="depositQrImage" alt="UPI deposit QR code"><div class="deposit-qr-actions"><a id="openDepositUpi" class="btn green" aria-disabled="true">Open UPI app</a><button id="downloadDepositQr" class="btn secondary" type="button">Download QR</button><button id="continueDeposit" class="btn secondary" type="button">Continue to deposit request</button></div><p>UPI app na khule to QR download karke kisi aur device se scan karein.</p>';
  document.body.append(qrDialog);

  function presentQr() {
    const image = qrArea.querySelector('img');
    if (!image) return;
    const amount = amountInput.value;
    qrArea.dataset.qrAmount = amount;
    qrArea.dataset.qrLoading = '';
    qrDialog.dataset.upiUrl = qrArea.dataset.upiUrl || '';
    el('depositQrAmount').textContent = `Exact amount: ₹${Number(amount).toLocaleString('en-IN')}`;
    el('depositQrImage').src = image.src;
    const upiButton = el('openDepositUpi');
    if (qrDialog.dataset.upiUrl.startsWith('upi://pay?')) {
      upiButton.href = qrDialog.dataset.upiUrl;
      upiButton.removeAttribute('aria-disabled');
      upiButton.hidden = false;
    } else {
      upiButton.removeAttribute('href');
      upiButton.setAttribute('aria-disabled', 'true');
      upiButton.hidden = true;
    }
    if (!qrDialog.open) qrDialog.showModal();
  }

  const qrObserver = new MutationObserver(presentQr);
  qrObserver.observe(qrArea, { childList: true, subtree: true });
  el('downloadDepositQr').addEventListener('click', async () => {
    const image = el('depositQrImage');
    if (!image.src) return;
    let downloadUrl = image.src;
    let objectUrl = '';
    try {
      if (!downloadUrl.startsWith('data:image/')) {
        const response = await fetch(downloadUrl, { cache: 'no-store' });
        if (!response.ok) throw new Error('QR download nahi ho saka.');
        objectUrl = URL.createObjectURL(await response.blob());
        downloadUrl = objectUrl;
      }
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `KhiladiAdda24-Deposit-${amountInput.value}.png`;
      document.body.append(link);
      link.click();
      link.remove();
    } catch (error) {
      notify(error.message || 'QR download nahi ho saka.', true);
    } finally {
      if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  });
  el('continueDeposit').addEventListener('click', () => {
    qrDialog.close();
    el('depositForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
})();
