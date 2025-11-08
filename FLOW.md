# Application Flow and Component Details

This document outlines the architecture and data flow of the Live-Agent application.

```
C:\Users\huzai\vs-code-projects\Live-Agent\
├── .dockerignore
├── .gitignore
├── Dockerfile
├── FLOW.md
├── main.py
├── README.md
├── requirements.txt
├── detail_agent\
│   ├── __init__.py
│   └── agent.py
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
    - **Messages display area**: Shows the conversation transcripts and detailed analysis.
- **Libraries**:
    - **Chart.js**: Used for rendering the trend analysis charts.

### `app.js`
- **Purpose**: This is the core JavaScript file that manages the frontend logic.
- **Functionality**:
    - **WebSocket Communication**: Establishes and manages the WebSocket connection with the backend.
    - **DOM Manipulation**: Dynamically updates the HTML to display messages, transcripts, and analysis.
    - **Event Handling**: Manages clicks on the "Start Mic" and "Stop Mic" buttons.
    - **Chart Rendering**: Receives chart data from the backend and uses Chart.js to render the charts.

### `audio-player.js` & `pcm-player-processor.js`
- **Purpose**: These files are responsible for playing the audio stream received from the backend.
- **`pcm-player-processor.js`**: An `AudioWorkletProcessor` that buffers incoming PCM audio data and plays it, ensuring smooth audio playback.

### `audio-recorder.js` & `pcm-recorder-processor.js`
- **Purpose**: These files handle capturing audio from the user's microphone.
- **`pcm-recorder-processor.js`**: An `AudioWorkletProcessor` that captures PCM audio data from the microphone and sends it to `app.js` to be transmitted to the backend.

## Backend (`main.py`)

The backend is a FastAPI application that orchestrates the agents and communicates with the frontend.

- **Purpose**: To serve the frontend, manage WebSocket connections, and run the agent logic.
- **Framework**: FastAPI.
- **Key Features**:
    - **Static File Serving**: Serves the `index.html` and other static files.
    - **WebSocket Endpoint (`/ws/{user_id}`)**: Handles real-time, bidirectional communication with the client.
    - **Agent Orchestration**: Manages the two-agent setup (`live_agent` and `detail_analysis_agent`).

## Agents

The application uses a two-agent architecture to provide both real-time responses and detailed analysis.

### `google_search_agent/agent.py` (`live_agent`)
- **Purpose**: To provide a quick, conversational response to the user's query in real-time.
- **Model**: `gemini-2.5-flash-native-audio-preview-09-2025` (optimized for live voice interaction).
- **Functionality**:
    - Processes the user's audio input.
    - Transcribes the audio to text.
    - Uses Google Search to find relevant information.
    - Generates a brief, conversational audio response.
    - Sends the audio response and conversation transcripts back to the frontend.

### `detail_agent/agent.py` (`detail_analysis_agent`)
- **Purpose**: To provide a more in-depth analysis of the conversation after the initial interaction.
- **Model**: `gemini-2.5-flash`.
- **Functionality**:
    - Is triggered after the `live_agent` completes its turn.
    - Retrieves the conversation transcripts from the shared session state.
    - Analyzes the transcripts to determine if a trend analysis is required.
    - If needed, it uses Google Search to gather historical data.
    - Generates a JSON object containing data for charts and key insights.
    - Sends the JSON object to the frontend for display.

## Application Data Flow

1.  **Initiation**: The user navigates to the web page and clicks "Start Mic".
2.  **Connection**: `app.js` establishes a WebSocket connection with the backend (`main.py`).
3.  **Audio Streaming (Client to Server)**:
    - The browser captures audio from the microphone.
    - The audio is sent in PCM format to the backend via the WebSocket.
4.  **Live Agent Processing (Backend)**:
    - `main.py` receives the audio and passes it to the `live_agent`.
    - The `live_agent` processes the audio, gets an answer from Google Search, and generates an audio response and transcripts.
5.  **Response (Server to Client)**:
    - The backend streams the audio response and transcripts back to the client.
6.  **Frontend Update (Live)**:
    - `app.js` plays the received audio.
    - The conversation transcripts are displayed in the UI.
7.  **Detailed Analysis Trigger (Backend)**:
    - After the live interaction, `main.py` triggers the `detail_analysis_agent`, passing the transcripts.
8.  **Detailed Analysis Processing (Backend)**:
    - The `detail_analysis_agent` analyzes the conversation, performs a search if needed, and creates a JSON object with chart data and insights.
9.  **Detailed Analysis (Server to Client)**:
    - The backend sends the JSON object to the client.
10. **Frontend Update (Detailed)**:
    - `app.js` receives the JSON, and if it contains chart data, it uses Chart.js to render a chart and display the insights in the "Detailed Analysis" section.
11. **Termination**: The user clicks "Stop Mic" to end the session.