// popup.js

/**
 * Saves the user's model selection to Chrome's sync storage.
 */
function saveModelSelection() {
  const selectedModel = document.querySelector('input[name="model"]:checked').value;
  chrome.storage.sync.set({ selectedModel: selectedModel }, () => {
    // You can add a confirmation message here if you like.
    console.log(`Model selection saved: ${selectedModel}`);
  });
}

/**
 * Restores the model selection from Chrome's sync storage when the popup is opened.
 * Defaults to 'flash' if no selection has been saved.
 */
function restoreModelSelection() {
  // Default to 'gemini-1.5-flash-latest' if no value is stored.
  chrome.storage.sync.get({ selectedModel: 'gemini-1.5-flash-latest' }, (items) => {
    const model = items.selectedModel;
    const radioToSelect = document.querySelector(`input[name="model"][value="${model}"]`);
    if (radioToSelect) {
      radioToSelect.checked = true;
    }
  });
}

// Add event listeners once the popup's DOM is fully loaded.
document.addEventListener('DOMContentLoaded', () => {
  // Restore the previously selected model.
  restoreModelSelection();

  // Add listeners to the radio buttons to save the selection when it changes.
  const radioButtons = document.querySelectorAll('input[name="model"]');
  radioButtons.forEach(radio => {
    radio.addEventListener('change', saveModelSelection);
  });
});
