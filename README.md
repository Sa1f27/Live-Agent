# 🎙️ Live Agent: Real-time Speech-to-Speech AI 
### This is a Live Agent for me (Huzaifah), a fully autonomous, conversational AI agent. It operates on a real-time speech-to-speech model, allowing it to listen, think, and respond vocally in a continuous, natural conversation flow.

The agent is built to be "persona-driven," meaning it can adopt a specific character, knowledge base, or role. The primary demonstration is a seamless, one-on-one interview conducted entirely by the AI, showcasing its ability to handle dynamic, unscripted conversation without any human intervention.


<img width="1859" height="846" alt="image" src="https://github.com/user-attachments/assets/1dbce6bb-4c19-46e9-a398-c258dd230503" />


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

1.  Click the **"Talk to Me"** button to begin the conversation.
2.  Speak into your microphone. The agent will listen and respond in real-time.
3.  The conversation will be displayed in the UI, with clear labels for your speech and the agent's responses.
4.  Click the **"Stop Mic"** button to end the session.

## Message Types

- **You**: Transcript of your speech.
- **Huzaifah**: Transcript of the agent's speech.

## Technical Details

- **Backend**: FastAPI
- **AI/ML**: Google ADK, Gemini `gemini-2.5-flash-native-audio-preview-09-2025`
- **Frontend**: HTML, CSS, JavaScript
- **Real-time Communication**: WebSockets
- **Audio Processing**: Audio Worklets
