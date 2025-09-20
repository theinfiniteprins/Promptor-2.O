// This function is injected into the active page to get the currently selected text.
function getSelectedText() {
  return window.getSelection().toString();
}

// This function is injected into the active page to replace the selected text.
// It reliably handles textareas, input fields, and contentEditable elements.
function replaceSelectedText(newText) {
  // Using execCommand is a straightforward way to handle replacement in various contexts.
  // While officially deprecated, it has widespread support and is reliable for this use case.
  try {
    document.execCommand('insertText', false, newText);
  } catch (e) {
    console.error('Failed to replace text using execCommand:', e);
    // Fallback for environments where execCommand might fail or be unsupported.
    const activeElement = document.activeElement;
    if (activeElement) {
      if (typeof activeElement.selectionStart === 'number' && typeof activeElement.selectionEnd === 'number') {
        const start = activeElement.selectionStart;
        const end = activeElement.selectionEnd;
        const originalValue = activeElement.value;
        activeElement.value = originalValue.substring(0, start) + newText + originalValue.substring(end);
      }
    }
  }
}

// This function replaces the current selection with new text and leaves the new text selected.
// This is crucial for the "loading -> result" replacement flow.
function replaceAndSelect(textToInsert) {
  const activeElement = document.activeElement;
  const isInput = activeElement && (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA') && typeof activeElement.selectionStart === 'number';

  // Handle input fields and textareas
  if (isInput) {
    const start = activeElement.selectionStart;
    const end = activeElement.selectionEnd;
    const originalValue = activeElement.value;
    activeElement.value = originalValue.substring(0, start) + textToInsert + originalValue.substring(end);
    
    // Reselect the newly inserted text
    activeElement.focus();
    activeElement.setSelectionRange(start, start + textToInsert.length);
    return;
  }

  // Handle contentEditable and other elements
  const selection = window.getSelection();
  if (selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const textNode = document.createTextNode(textToInsert);
    range.insertNode(textNode);
    
    // Re-select the content we just inserted
    range.selectNode(textNode);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

// Main function to call the Google AI API and process the response.
async function enhanceText(originalText, apiKey, tabId, model) {
  const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  
  // The prompt structure as requested.
  const prompt = `Enhance the below prompt and in output just give enhanced prompt nothing else:\n\n${originalText}`;

  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: prompt
          }]
        }]
      }),
    });

    if (!response.ok) {
      const errorBody = await response.json();
      throw new Error(`API request failed: ${response.status} ${response.statusText}. Details: ${JSON.stringify(errorBody)}`);
    }

    const data = await response.json();
    
    // Safely extract the text from the API response.
    const enhancedText = data.candidates?.[0]?.content?.parts?.[0]?.text;

    if (enhancedText) {
      // Success: Replace the "Enhancing..." text with the final result.
      chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: replaceSelectedText,
        args: [enhancedText.trim()],
      });
    } else {
      console.error('Could not find enhanced text in API response:', JSON.stringify(data));
      // API returned ok, but no text. Restore original.
      chrome.scripting.executeScript({
        target: { tabId: tabId },
        func: replaceSelectedText,
        args: [originalText], // Restore original text
      });
    }
  } catch (error) {
    // API call failed. Restore original.
    console.error('Error enhancing text:', error);
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: replaceSelectedText,
      args: [originalText], // Restore original text
    });
  }
}

// Listener for the keyboard shortcut command defined in manifest.json.
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'enhance-text') {
    return;
  }

  // 1. Check if the API key and selected model are stored.
  chrome.storage.sync.get(['apiKey', 'selectedModel'], async ({ apiKey, selectedModel }) => {
    if (!apiKey) {
      // If no API key is found, open the options page for the user to add one.
      chrome.runtime.openOptionsPage();
      return;
    }
    
    // Set default model if none is selected
    const modelToUse = selectedModel || 'gemini-1.5-flash-latest';

    // 2. Get the currently selected text from the page.
    const injectionResults = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: getSelectedText,
    });

    if (chrome.runtime.lastError || !injectionResults || !injectionResults[0].result) {
      console.log("Promptor: No text selected or script injection failed.");
      return;
    }
    
    const selectedText = injectionResults[0].result;
    if (selectedText.trim().length === 0) {
      return; // Don't do anything for empty selections.
    }

    // 3. Immediately replace the selected text with a loading message, keeping it selected.
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: replaceAndSelect,
      args: ["Enhancing your prompt..."],
    });

    // 4. Call the main function to get the enhanced text from the API.
    // Pass the original text, the retrieved API key, and the selected model.
    enhanceText(selectedText, apiKey, tab.id, modelToUse);
  });
});
