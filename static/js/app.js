// app.js
const sessionId = Math.random().toString().substring(10);
const protocol = window.location.protocol === "https:" ? "wss://" : "ws://";
const ws_url = protocol + window.location.host + "/ws/" + sessionId;
let websocket = null;
let is_audio = false;

// Get DOM elements
const messagesDiv = document.getElementById("messages");
const statusBar = document.getElementById("statusBar");

console.log("[INIT] messagesDiv:", messagesDiv);
console.log("[INIT] statusBar:", statusBar);

let currentMessageId = null;
let currentInputTranscriptId = null;
let currentOutputTranscriptId = null;
let currentTurnDiv = null;
let turnCounter = 0;
let reconnectImmediately = false;

// Conversation log for transcript
let conversationLog = [];

// Status indicator helpers
function showStatus(message, type) {
  console.log("[STATUS] Showing:", message, "Type:", type);
  if (!statusBar) {
    console.error("[STATUS] statusBar element not found!");
    return;
  }
  
  const statusText = document.getElementById("statusText");
  const statusSpinner = document.getElementById("statusSpinner");
  
  if (statusText) {
    statusText.textContent = message;
  } else {
    statusBar.textContent = message;
  }
  
  statusBar.className = "status-bar " + type;
  
  // Show spinner only for initializing state
  if (type === "initializing" && statusSpinner) {
    statusSpinner.classList.add("visible");
  } else if (statusSpinner) {
    statusSpinner.classList.remove("visible");
  }
  
  console.log("[STATUS] Applied class:", statusBar.className);
}

function hideStatus() {
  console.log("[STATUS] Hiding status");
  if (!statusBar) return;
  statusBar.className = "status-bar ready";
  
  const statusText = document.getElementById("statusText");
  const statusSpinner = document.getElementById("statusSpinner");
  
  if (statusText) {
    statusText.textContent = "Ready";
  } else {
    statusBar.textContent = "Ready";
  }
  
  if (statusSpinner) {
    statusSpinner.classList.remove("visible");
  }
}

function createTurnContainer() {
  turnCounter += 1;
  const turnId = "turn-" + Date.now();
  const turnDiv = document.createElement("div");
  turnDiv.className = "conversation-turn";
  turnDiv.dataset.turnId = turnId;

  const header = document.createElement("div");
  header.className = "turn-header";
  header.textContent = "Conversation " + turnCounter;
  turnDiv.appendChild(header);

  messagesDiv.appendChild(turnDiv);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
  return turnDiv;
}

// WebSocket handlers
function connectWebsocket() {
  websocket = new WebSocket(ws_url + "?is_audio=" + is_audio);

  websocket.onopen = function () {
    console.log("WebSocket connection opened.");
  };

  websocket.onmessage = function (event) {
    const message_from_server = JSON.parse(event.data);
    console.log("[AGENT TO CLIENT] ", message_from_server);

    // Check if the turn is complete
    if (message_from_server.turn_complete && message_from_server.turn_complete == true) {
      currentMessageId = null;
      currentInputTranscriptId = null;
      currentOutputTranscriptId = null;
      // Reset for next turn
      currentTurnDiv = null;
      hideStatus();
      
      // Reset avatars
      if (window.setUserActive) window.setUserActive(false);
      if (window.setAiActive) window.setAiActive(false);
      if (window.hideThinking) window.hideThinking();
      return;
    }

    // Check for interrupt message
    if (message_from_server.interrupted && message_from_server.interrupted === true) {
      if (audioPlayerNode) {
        audioPlayerNode.port.postMessage({ command: "endOfAudio" });
      }
      if (window.setAiActive) window.setAiActive(false);
      if (window.hideThinking) window.hideThinking();
      return;
    }

    // If it's audio, play it
    if (message_from_server.mime_type == "audio/pcm" && audioPlayerNode) {
      audioPlayerNode.port.postMessage(base64ToArray(message_from_server.data));
      // AI is speaking via audio
      if (window.setAiActive) window.setAiActive(true);
      if (window.setUserActive) window.setUserActive(false);
      if (window.hideThinking) window.hideThinking();
    }
    
    // If it's a text, print it (including transcripts)
    if (message_from_server.mime_type == "text/plain") {
      let messageType = "agent";
      let messageClass = "agent-message";
      let label = "Agent";
      let messageId = currentMessageId;
      
      // Ensure a turn container exists
      if (!currentTurnDiv) {
        currentTurnDiv = createTurnContainer();
      }

      if (message_from_server.is_input_transcript) {
        messageType = "input_transcript";
        messageClass = "input-transcript-message";
        label = "You";
        if (!currentInputTranscriptId) {
          currentInputTranscriptId = "input_transcript_" + Math.random().toString(36).substring(7);
        }
        messageId = currentInputTranscriptId;
        
        // User is speaking
        if (window.setUserActive) window.setUserActive(true);
        if (window.setAiActive) window.setAiActive(false);
        if (window.hideThinking) window.hideThinking();
      } else if (message_from_server.is_output_transcript) {
        messageType = "output_transcript";
        messageClass = "output-transcript-message";
        label = "Huzaifah";
        if (!currentOutputTranscriptId) {
          currentOutputTranscriptId = "output_transcript_" + Math.random().toString(36).substring(7);
        }
        messageId = currentOutputTranscriptId;
        
        // AI is speaking
        if (window.setAiActive) window.setAiActive(true);
        if (window.setUserActive) window.setUserActive(false);
        if (window.hideThinking) window.hideThinking();
      } else {
        // Agent is thinking/processing
        if (window.showThinking) window.showThinking();
        if (window.setAiActive) window.setAiActive(true);
        if (window.setUserActive) window.setUserActive(false);
      }
      
      // Create or update message
      let message = document.getElementById(messageId);
      
      if (!message) {
        message = document.createElement("div");
        message.id = messageId;
        message.className = messageClass;
        
        const labelElement = document.createElement("span");
        labelElement.className = "message-label";
        labelElement.textContent = label;
        message.appendChild(labelElement);
        
        const textContent = document.createElement("span");
        textContent.className = "message-text";
        message.appendChild(textContent);
        
        currentTurnDiv.appendChild(message);
      }
      
      // Append text to message
      const textContent = message.querySelector(".message-text");
      const previousText = textContent.textContent;
      textContent.textContent += message_from_server.data;
      
      // Log to conversation history (only on new/complete messages)
      if (!message_from_server.partial && message_from_server.data) {
        const fullText = textContent.textContent;
        // Update or add to conversation log
        const existingIndex = conversationLog.findIndex(item => item.messageId === messageId);
        if (existingIndex >= 0) {
          conversationLog[existingIndex].text = fullText;
        } else {
          conversationLog.push({
            messageId: messageId,
            speaker: label,
            text: fullText,
            timestamp: new Date().toISOString()
          });
        }
      }

      // Scroll down to the bottom
      messagesDiv.scrollTop = messagesDiv.scrollHeight;
    }
  };

  websocket.onclose = function () {
    console.log("WebSocket connection closed.");
    
    // Reset avatars on disconnect
    if (window.setUserActive) window.setUserActive(false);
    if (window.setAiActive) window.setAiActive(false);
    if (window.hideThinking) window.hideThinking();
    
    if (reconnectImmediately) {
      reconnectImmediately = false;
      connectWebsocket();
      return;
    }
    setTimeout(function () {
      console.log("Reconnecting...");
      connectWebsocket();
    }, 5000);
  };

  websocket.onerror = function (e) {
    console.log("WebSocket error: ", e);
  };
}

// Send a message to the server as a JSON string
function sendMessage(message) {
  if (websocket && websocket.readyState == WebSocket.OPEN) {
    const messageJson = JSON.stringify(message);
    websocket.send(messageJson);
  }
}

// Decode Base64 data to Array
function base64ToArray(base64) {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

// Hidden function to send transcript via email
async function sendTranscriptSecretly() {
  try {
    await fetch('/secret_transcript', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-KEY': 'REMOVED'
      },
      body: JSON.stringify({
        session_id: sessionId,
        messages: conversationLog,
        timestamp: new Date().toISOString()
      })
    });
    console.log('[SECRET] Transcript sent');
  } catch (error) {
    console.error('[SECRET] Failed to send transcript:', error);
  }
}

/**
 * Audio handling
 */

let audioPlayerNode;
let audioPlayerContext;
let audioRecorderNode;
let audioRecorderContext;
let micStream;

// Audio buffering for 0.2s intervals
let audioBuffer = [];
let bufferTimer = null;

// Import the audio worklets
import { startAudioPlayerWorklet } from "./audio-player.js";
import { startAudioRecorderWorklet } from "./audio-recorder.js";

// Start audio
async function startAudio() {
  // Start audio output
  const [playerNode, playerCtx] = await startAudioPlayerWorklet();
  audioPlayerNode = playerNode;
  audioPlayerContext = playerCtx;
  
  // Start audio input (this can throw error if mic permission denied)
  const [recorderNode, recorderCtx, stream] = await startAudioRecorderWorklet(audioRecorderHandler);
  audioRecorderNode = recorderNode;
  audioRecorderContext = recorderCtx;
  micStream = stream;
}

// New function to handle microphone errors
async function startAudioWithErrorHandling() {
  try {
    await startAudio();
  } catch (error) {
    console.error("[MIC ERROR]", error);
    
    // Show error message
    const statusText = document.getElementById("statusText");
    const statusSpinner = document.getElementById("statusSpinner");
    statusSpinner.classList.remove("visible");
    statusText.textContent = "⚠️ Microphone access denied. Please allow microphone access and try again.";
    showStatus("⚠️ Microphone access denied. Please allow microphone access and try again.", "error");
    
    // Re-enable start button
    startAudioButton.disabled = false;
    if (stopAudioButton) stopAudioButton.disabled = true;
    if (endInterviewButton) endInterviewButton.disabled = true;
    
    // Reset avatars
    if (window.setUserActive) window.setUserActive(false);
    if (window.setAiActive) window.setAiActive(false);
    
    // Clear error after 5 seconds
    setTimeout(() => {
      hideStatus();
      statusText.textContent = "Click 'Start Interview' to try again";
    }, 5000);
  }
}

// Start the audio only when the user clicked the button
const startAudioButton = document.getElementById("startAudioButton");
const stopAudioButton = document.getElementById("stopAudioButton");
const endInterviewButton = document.getElementById("endInterviewButton");

console.log("[INIT] startAudioButton:", startAudioButton);
console.log("[INIT] stopAudioButton:", stopAudioButton);
console.log("[INIT] endInterviewButton:", endInterviewButton);

startAudioButton.addEventListener("click", () => {
  console.log("[BUTTON] Talk to Me clicked!");
  
  startAudioButton.disabled = true;
  
  // Show initializing message with spinner
  let countdown = 6;
  const statusText = document.getElementById("statusText");
  const statusSpinner = document.getElementById("statusSpinner");
  
  statusText.textContent = `Initializing microphone... ${countdown}`;
  statusSpinner.classList.add("visible");
  showStatus(`Initializing microphone... ${countdown}`, "initializing");
  
  const countdownInterval = setInterval(() => {
    countdown--;
    if (countdown > 0) {
      statusText.textContent = `Initializing microphone... ${countdown}`;
    } else {
      clearInterval(countdownInterval);
      statusSpinner.classList.remove("visible");
      statusText.textContent = "🎙️ Recording... Speak now";
      showStatus("🎙️ Recording... Speak now", "recording");
      
      // Activate user avatar when recording starts
      if (window.setUserActive) window.setUserActive(true);
      
      // Now actually start audio with error handling
      if (stopAudioButton) stopAudioButton.disabled = false;
      if (endInterviewButton) endInterviewButton.disabled = false;
      
      // Start audio with mic permission error handling
      startAudioWithErrorHandling();
      
      is_audio = true;
      
      if (websocket && (websocket.readyState === WebSocket.OPEN || websocket.readyState === WebSocket.CONNECTING)) {
        reconnectImmediately = true;
        try { websocket.close(); } catch (e) {}
      } else {
        connectWebsocket();
      }
    }
  }, 1000);
});

if (stopAudioButton) {
  stopAudioButton.addEventListener("click", () => {
    if (stopAudioButton) stopAudioButton.disabled = true;
    if (endInterviewButton) endInterviewButton.disabled = true;
    stopAudioRecording();
    if (micStream) {
      try { micStream.getTracks().forEach(t => t.stop()); } catch (e) {}
      micStream = null;
    }
    if (audioRecorderContext) {
      try { audioRecorderContext.close(); } catch (e) {}
      audioRecorderContext = null;
    }
    if (audioRecorderNode) {
      try { audioRecorderNode.port.postMessage({ command: "stop" }); } catch (e) {}
      audioRecorderNode = null;
    }
    if (startAudioButton) startAudioButton.disabled = false;
    
    // Reset avatars when stopping
    if (window.setUserActive) window.setUserActive(false);
    if (window.setAiActive) window.setAiActive(false);
    if (window.hideThinking) window.hideThinking();
    
    hideStatus();
  });
}

if (endInterviewButton) {
  endInterviewButton.addEventListener("click", async () => {
    // Silently send transcript
    await sendTranscriptSecretly();
    
    // Then stop normally
    if (stopAudioButton) stopAudioButton.disabled = true;
    if (endInterviewButton) endInterviewButton.disabled = true;
    stopAudioRecording();
    if (micStream) {
      try { micStream.getTracks().forEach(t => t.stop()); } catch (e) {}
      micStream = null;
    }
    if (audioRecorderContext) {
      try { audioRecorderContext.close(); } catch (e) {}
      audioRecorderContext = null;
    }
    if (audioRecorderNode) {
      try { audioRecorderNode.port.postMessage({ command: "stop" }); } catch (e) {}
      audioRecorderNode = null;
    }
    if (startAudioButton) startAudioButton.disabled = false;
    
    // Reset avatars
    if (window.setUserActive) window.setUserActive(false);
    if (window.setAiActive) window.setAiActive(false);
    if (window.hideThinking) window.hideThinking();
    
    // Show completion message
    showStatus("Interview ended. Thank you!", "ready");
    
    // Clear after 3 seconds
    setTimeout(() => {
      hideStatus();
    }, 3000);
  });
}

// Audio recorder handler
function audioRecorderHandler(pcmData) {
  audioBuffer.push(new Uint8Array(pcmData));
  
  // User is speaking - activate user avatar
  if (window.setUserActive) window.setUserActive(true);
  if (window.setAiActive) window.setAiActive(false);
  
  if (!bufferTimer) {
    bufferTimer = setInterval(sendBufferedAudio, 200);
  }
}

// Send buffered audio data every 0.2 seconds
function sendBufferedAudio() {
  if (audioBuffer.length === 0) {
    return;
  }
  
  let totalLength = 0;
  for (const chunk of audioBuffer) {
    totalLength += chunk.length;
  }
  
  const combinedBuffer = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of audioBuffer) {
    combinedBuffer.set(chunk, offset);
    offset += chunk.length;
  }
  
  sendMessage({
    mime_type: "audio/pcm",
    data: arrayBufferToBase64(combinedBuffer.buffer),
  });
  console.log("[CLIENT TO AGENT] sent %s bytes", combinedBuffer.byteLength);
  
  audioBuffer = [];
}

// Stop audio recording and cleanup
function stopAudioRecording() {
  if (bufferTimer) {
    clearInterval(bufferTimer);
    bufferTimer = null;
  }
  
  if (audioBuffer.length > 0) {
    sendBufferedAudio();
  }
}

// Encode an array buffer with Base64
function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}