# Application Flow and Component Details

This document outlines the architecture and data flow of the Live-Agent application.

```
C:\Users\huzai\vs-code-projects\Live-Agent\
├── .dockerignore
├── .gitignore
├── BIO.txt
├── Dockerfile
├── FLOW.md
├── main.py
├── README.md
├── requirements.txt
├── google_search_agent\
│   ├── __init__.py
│   └── agent.py
└── static\
    ├── index.html
    └── js\
        ├── app.js
        ├── audio-player.js
        ├── audio-recorder.js
        ├── pcm-player-processor.js
        └── pcm-recorder-processor.js
```

## Frontend (`static/`)

The frontend is responsible for the user interface and interaction.

### `index.html`
- **Purpose**: This is the main page of the application that the user interacts with.
- **Features**:
    - **"Start Mic" button**: Initiates the audio recording and WebSocket connection.
    - **"Stop Mic" button**: Stops the audio recording.
    - **Messages display area**: Shows the conversation transcripts.

### `app.js`
- **Purpose**: This is the core JavaScript file that manages the frontend logic.
- **Functionality**:
    - **WebSocket Communication**: Establishes and manages the WebSocket connection with the backend.
    - **DOM Manipulation**: Dynamically updates the HTML to display messages and transcripts.
    - **Event Handling**: Manages clicks on the "Start Mic" and "Stop Mic" buttons.

### `audio-player.js` & `pcm-player-processor.js`
- **Purpose**: These files are responsible for playing the audio stream received from the backend.
- **`pcm-player-processor.js`**: An `AudioWorkletProcessor` that buffers incoming PCM audio data and plays it, ensuring smooth audio playback.

### `audio-recorder.js` & `pcm-recorder-processor.js`
- **Purpose**: These files handle capturing audio from the user's microphone.
- **`pcm-recorder-processor.js`**: An `AudioWorkletProcessor` that captures PCM audio data from the microphone and sends it to `app.js` to be transmitted to the backend.

## Backend (`main.py`)

The backend is a FastAPI application that orchestrates the agent and communicates with the frontend.

- **Purpose**: To serve the frontend, manage WebSocket connections, and run the agent logic.
- **Framework**: FastAPI.
- **Key Features**:
    - **Static File Serving**: Serves the `index.html` and other static files.
    - **WebSocket Endpoint (`/ws/{user_id}`)**: Handles real-time, bidirectional communication with the client.
    - **Agent Orchestration**: Manages the `live_agent`.

## Agent

The application uses a single agent to provide real-time responses.

### `google_search_agent/agent.py` (`live_agent`)
- **Purpose**: To provide a quick, conversational response to the user's query in real-time, acting as a specific persona.
- **Model**: `gemini-2.5-flash-native-audio-preview-09-2025`.
- **Functionality**:
    - Processes the user's audio input.
    - Transcribes the audio to text.
    - Uses Google Search to find relevant information for external queries.
    - Generates a conversational audio response based on the persona defined in `BIO.txt`.
    - Sends the audio response and conversation transcripts back to the frontend.

## Application Data Flow

1.  **Initiation**: The user navigates to the web page and clicks "Start Mic".
2.  **Connection**: `app.js` establishes a WebSocket connection with the backend (`main.py`).
3.  **Audio Streaming (Client to Server)**:
    - The browser captures audio from the microphone.
    - The audio is sent in PCM format to the backend via the WebSocket.
4.  **Live Agent Processing (Backend)**:
    - `main.py` receives the audio and passes it to the `live_agent`.
    - The `live_agent` processes the audio, gets an answer from Google Search if needed, and generates an audio response and transcripts based on its persona.
5.  **Response (Server to Client)**:
    - The backend streams the audio response and transcripts back to the client.
6.  **Frontend Update (Live)**:
    - `app.js` plays the received audio.
    - The conversation transcripts are displayed in the UI.
7.  **Termination**: The user clicks "Stop Mic" to end the session.
