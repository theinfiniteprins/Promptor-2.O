// This function is injected into the active page to get the currently selected text.
function getSelectedText() {
  return window.getSelection().toString();
}

// This function is injected into the active page to replace the selected text.
// It reliably handles textareas, input fields, and contentEditable elements.
function replaceSelectedText(newText) {
  // Using execCommand is a straightforward way to handle replacement in various contexts.
  try {
    document.execCommand('insertText', false, newText);
  } catch (e) {
    console.error('Failed to replace text using execCommand:', e);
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

  if (isInput) {
    const start = activeElement.selectionStart;
    const end = activeElement.selectionEnd;
    const originalValue = activeElement.value;
    activeElement.value = originalValue.substring(0, start) + textToInsert + originalValue.substring(end);
    
    activeElement.focus();
    activeElement.setSelectionRange(start, start + textToInsert.length);
    return;
  }

  const selection = window.getSelection();
  if (selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const textNode = document.createTextNode(textToInsert);
    range.insertNode(textNode);
    
    range.selectNode(textNode);
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

// A generic function to call the Gemini API.
async function callGemini(prompt, apiKey, model) {
  const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    }),
  });

  if (!response.ok) {
    const errorBody = await response.json();
    throw new Error(`API request failed: ${response.status} ${response.statusText}. Details: ${JSON.stringify(errorBody)}`);
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!text) {
    throw new Error('Could not find text in API response.');
  }
  return text.trim();
}

// Main function to enhance text.
async function enhanceText(originalText, apiKey, tabId, model) {
  const prompt = `Enhance the below prompt and in output just give enhanced prompt nothing else:\n\n${originalText}`;
  try {
    const enhancedText = await callGemini(prompt, apiKey, model);
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: replaceSelectedText,
      args: [enhancedText],
    });
  } catch (error) {
    console.error('Error enhancing text:', error);
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: replaceSelectedText,
      args: [originalText], // Restore original text
    });
  }
}

// New function to handle the two-step JSON conversion process.
async function convertTextToJson(originalText, apiKey, tabId) {
  const model = 'gemini-2.5-flash'; // Hardcoded as per request
  
  try {
    // Step 1: Enhance the original text.
    const enhancePrompt = `Enhance the below prompt and in output just give enhanced prompt nothing else:\n\n${originalText}`;
    const enhancedText = await callGemini(enhancePrompt, apiKey, model);

    // Step 2: Convert the enhanced text to JSON.
    const jsonPrompt = `Convert the following text into a structured JSON format. The JSON should represent the key entities and their relationships in the text. Only output the raw JSON object, without any markdown formatting (like \`\`\`json) or extra explanations.\n\n${enhancedText}`;
    let jsonText = await callGemini(jsonPrompt, apiKey, model);

    // Clean up potential markdown formatting from the response
    jsonText = jsonText.replace(/^```json\s*/, '').replace(/```$/, '').trim();

    // Final Step: Replace the text on the page with the result.
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: replaceSelectedText,
      args: [jsonText],
    });

  } catch (error) {
    console.error('Error converting text to JSON:', error);
    // If anything fails, restore the original text.
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: replaceSelectedText,
      args: [originalText],
    });
  }
}

// Listener for the keyboard shortcut commands defined in manifest.json.
chrome.commands.onCommand.addListener(async (command, tab) => {
  // 1. Check if the API key is stored.
  chrome.storage.sync.get(['apiKey', 'selectedModel'], async ({ apiKey, selectedModel }) => {
    if (!apiKey) {
      chrome.runtime.openOptionsPage();
      return;
    }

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

    // 3. Handle the specific command that was triggered.
    if (command === 'enhance-text') {
      const modelToUse = selectedModel || 'gemini-2.5-flash';
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: replaceAndSelect,
        args: ["Enhancing your prompt..."],
      });
      enhanceText(selectedText, apiKey, tab.id, modelToUse);
    } else if (command === 'convert-to-json') {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: replaceAndSelect,
        args: ["Converting to JSON..."],
      });
      convertTextToJson(selectedText, apiKey, tab.id);
    }
  });
});
