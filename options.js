// Saves options to chrome.storage.sync.
function saveOptions() {
  const apiKey = document.getElementById('apiKey').value;
  chrome.storage.sync.set({
    apiKey: apiKey
  }, function() {
    // Update status to let user know options were saved.
    const status = document.getElementById('status');
    status.textContent = 'API Key saved successfully.';
    setTimeout(function() {
      status.textContent = '';
    }, 2000);
  });
}

// Restores the API key input field state using the preferences stored in chrome.storage.
function restoreOptions() {
  chrome.storage.sync.get({ apiKey: '' }, function(items) {
    document.getElementById('apiKey').value = items.apiKey;
  });
}

document.addEventListener('DOMContentLoaded', restoreOptions);
document.getElementById('save').addEventListener('click', saveOptions);