# Live Agent with Google Search

This application demonstrates a real-time, conversational AI agent using Google's ADK and Gemini models. The agent can engage in natural conversation, answer questions based on a predefined persona, and use Google Search for external queries.

## Features

- **Real-time Audio Streaming**: Bidirectional audio streaming for natural conversation.
- **Persona-based Responses**: The agent adopts the persona of "Mohammed Huzaifah," an AI/ML Engineer, using a biography from `BIO.txt`.
- **Google Search Integration**: The agent can use Google Search to answer questions outside its predefined knowledge.
- **Transcript Display**: Real-time transcripts of both user and agent speech are displayed in the UI.
- **Web-based UI**: A simple and clean web interface for interacting with the agent.

## Setup

1.  **Install dependencies:**
    ```bash
    pip install -r requirements.txt
    ```

2.  **Configure API key:**
    Create a `.env` file in the project root with your Google AI API key:
    ```
    GOOGLE_API_KEY=your_google_ai_api_key_here
    ```
    Get your API key from: [https://makersuite.google.com/app/apikey](https://makersuite.google.com/app/apikey)

3.  **Run the application:**
    ```bash
    python -m uvicorn main:app --reload --host 0.0.0.0 --port 8000
    ```

4.  **Open in browser:**
    Navigate to `http://localhost:8000`

## Usage

1.  Click the **"Start Mic"** button to begin the conversation.
2.  Speak into your microphone. The agent will listen and respond in real-time.
3.  The conversation will be displayed in the UI, with clear labels for your speech and the agent's responses.
4.  Click the **"Stop Mic"** button to end the session.

## Message Types

-   **You**: Transcript of your speech.
-   **Huzaifah**: Transcript of the agent's speech.

## Technical Details

-   **Backend**: FastAPI
-   **AI/ML**: Google ADK, Gemini `gemini-2.5-flash-native-audio-preview-09-2025`
-   **Frontend**: HTML, CSS, JavaScript
-   **Real-time Communication**: WebSockets
-   **Audio Processing**: Audio Worklets