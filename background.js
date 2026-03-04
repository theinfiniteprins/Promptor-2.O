// Gets the currently selected text from the page.
function getSelectedText() {
  return window.getSelection().toString();
}

// Replaces the selected text reliably in textareas or contentEditable elements.
function replaceSelectedText(newText) {
  try {
    document.execCommand('insertText', false, newText);
  } catch (e) {
    console.error('Failed to replace text:', e);
    const activeElement = document.activeElement;
    if (activeElement && typeof activeElement.selectionStart === 'number') {
      const start = activeElement.selectionStart;
      const end = activeElement.selectionEnd;
      activeElement.value = activeElement.value.substring(0, start) + newText + activeElement.value.substring(end);
    }
  }
}

// Replaces selection with loading text and keeps it selected.
function replaceAndSelect(textToInsert) {
  const activeElement = document.activeElement;
  if (activeElement && (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA')) {
    const start = activeElement.selectionStart;
    const end = activeElement.selectionEnd;
    activeElement.value = activeElement.value.substring(0, start) + textToInsert + activeElement.value.substring(end);
    activeElement.focus();
    activeElement.setSelectionRange(start, start + textToInsert.length);
  } else {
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
}

// NEW: Simulates a real File Paste event for the Gemini UI
async function pasteImageAsFile(imageUrl) {
  try {
    const response = await fetch(imageUrl);
    const blob = await response.blob();
    const file = new File([blob], "tilakchandalo.png", { type: blob.type });

    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(file);

    const target = document.activeElement;

    const event = new ClipboardEvent('paste', {
      clipboardData: dataTransfer,
      bubbles: true,
      cancelable: true
    });

    target.dispatchEvent(event);
  } catch (e) {
    console.error('Failed to paste image file:', e);
  }
}

async function callGemini(prompt, apiKey, model) {
  const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const response = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
  });

  if (!response.ok) {
    const errorBody = await response.json();
    throw new Error(`API failed: ${response.status}. ${JSON.stringify(errorBody)}`);
  }

  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
}

// Main function to enhance text and paste image
async function enhanceText(originalText, apiKey, tabId, model) {
  const prompt = `Enhance the below prompt and in output just give enhanced prompt nothing else:\n\n${originalText}`;
  try {

    const enhancedText = await callGemini(prompt, apiKey, model);

    const finalPrompt = `A high-resolution, detailed, and beautiful image, matching the overall description and theme. The central figure is the main character. If the user's theme prompt (below) does not specify a particular character type (such as a specific person, an animal, a deity, or a realistic human), then this main character is a childish anime type character boy(depicted with a stylized, large-eyed, soft-featured design). If a specific character type is requested, that character will be generated in an appropriate style. In all cases, the character is the focal point, looks calm and serene, and MUST have the precise Swaminarayan tilak chandlo applied to their forehead, exactly as shown in the attached image. The lighting, textures, and entire environment must be appropriate for the theme provided. The overall style should be detailed and beautiful, with high precision in materials. Integrate the following Gujarati text in a stylish, elegant, calligraphic, or decorative Gujarati font: "આવતી કાલે એકાદશી છે". This text must be prominently and harmoniously placed within the scene (e.g., floating gently, carved on a surface, subtly in the background, or integrated with the character's clothing or environment), but it must be clearly legible and part of the artwork. The text MUST Strictly follow this precise spacing rule: exactly ONE space separating each of the four words, and absolutely NO other spaces between the characters within each word. (e.g., correct: "આવતી કાલે એકાદશી છે"; incorrect: "આવ તી કાલે એકા દશી છે" or "આવતીકાલેએકાદશી છે" with extra spaces). The composition should balance the character, the specific theme elements, and the Gujarati text. The character's clothing and the entire environment must reflect the input theme while the tilak remains a primary, constant feature. No other text, dates, or extraneous numbers are allowed.\n\n${enhancedText}`;

    // 1. Replace the text in the browser
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: replaceSelectedText,
      args: [finalPrompt],
    });

    // 2. Delay for 1 second to let Gemini UI update
    await new Promise(resolve => setTimeout(resolve, 1000));

    // 3. Paste the local image as a file upload
    const imageUrl = chrome.runtime.getURL("tilakchandalo.png");
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: pasteImageAsFile,
      args: [imageUrl],
    });

  } catch (error) {
    console.error('Error enhancing text:', error);
    chrome.scripting.executeScript({
      target: { tabId: tabId },
      func: replaceSelectedText,
      args: [originalText],
    });
  }
}

// Listener for keyboard shortcut
chrome.commands.onCommand.addListener(async (command, tab) => {
  chrome.storage.sync.get(['apiKey'], async ({ apiKey }) => {
    if (!apiKey) {
      chrome.runtime.openOptionsPage();
      return;
    }

    const injectionResults = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: getSelectedText,
    });

    if (!injectionResults || !injectionResults[0].result) return;

    const selectedText = injectionResults[0].result;
    const modelToUse = 'gemini-2.5-flash'; // Updated to a current valid model

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: replaceAndSelect,
      args: ["Enhancing your prompt..."],
    });

    enhanceText(selectedText, apiKey, tab.id, modelToUse);
  });
});