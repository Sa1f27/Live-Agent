import requests
import os
import json
import asyncio
import base64
import warnings
import logging
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from datetime import datetime

from pathlib import Path
from dotenv import load_dotenv

from google.genai.types import (
    Part,
    Content,
    Blob,
)

from google.adk.runners import InMemoryRunner, Runner
from google.adk.agents import LiveRequestQueue
from google.adk.agents.run_config import RunConfig
from google.genai import types

from fastapi import FastAPI, WebSocket, Request, HTTPException, BackgroundTasks
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from starlette.websockets import WebSocketDisconnect

from ai_agent_voice.agent import live_agent

# Suppress warnings
warnings.filterwarnings("ignore", category=UserWarning, module="pydantic")
warnings.filterwarnings("ignore", message="there are non-text parts in the response")

# Reduce ADK logging verbosity (suppress "non-text parts" warnings)
logging.getLogger('google.genai').setLevel(logging.ERROR)
logging.getLogger('google.adk').setLevel(logging.ERROR)

#
# ADK Streaming
#

# Load Gemini API Key
load_dotenv()

APP_NAME = "ADK Streaming example"

root_agent = live_agent


async def start_agent_session(user_id, is_audio=False):
    """Starts an agent session"""

    # Create a Runner
    runner = InMemoryRunner(
        app_name=APP_NAME,
        agent=root_agent,
    )

    # Create a Session
    session = await runner.session_service.create_session(
        app_name=APP_NAME,
        user_id=user_id,
    )

    # Set response modalities - AUDIO only is sufficient for transcript
    if is_audio:
        modalities = ["AUDIO"]
    else:
        modalities = ["TEXT"]

    # --- START OF NEW CODE ---

    # 1. Define the male voice you want
    voice_config = types.VoiceConfig(
        prebuilt_voice_config=types.PrebuiltVoiceConfigDict(
            voice_name='Enceladus'  # <-- This is a male voice
        )
    )
    
    # 2. Define the speech configuration
    speech_config = types.SpeechConfig(
        voice_config=voice_config,
        language_code='en-US'  # Good practice to specify language
    )

    # --- END OF NEW CODE ---
    
    # Configure RunConfig with audio transcription
    run_config = RunConfig(
        response_modalities=modalities,
        speech_config=speech_config,  # <-- NEW: Pass the speech config here
        # Enable transcription for agent's speech output
        output_audio_transcription=types.AudioTranscriptionConfig() if is_audio else None,
        # Enable transcription for user's speech input
        input_audio_transcription=types.AudioTranscriptionConfig() if is_audio else None,
    )

    # Create a LiveRequestQueue for this session
    live_request_queue = LiveRequestQueue()

    # Start agent session
    live_events = runner.run_live(
        session=session,
        live_request_queue=live_request_queue,
        run_config=run_config,
    )
    return live_events, live_request_queue, session, runner


async def agent_to_client_messaging(websocket, live_events, session, is_audio, runner):
    """Agent to client communication"""
    # Accumulators for full transcripts
    full_input_transcript = ""
    full_output_transcript = ""
    
    async for event in live_events:
        # Check for input transcription (transcript of user's audio speech)
        if event.input_transcription:
            # input_transcription might be an object with a 'text' attribute
            if hasattr(event.input_transcription, 'text'):
                input_text = event.input_transcription.text
            else:
                input_text = str(event.input_transcription)
            
            if input_text:
                # Accumulate full transcript
                full_input_transcript += input_text
                
                message = {
                    "mime_type": "text/plain",
                    "data": input_text,
                    "partial": event.partial,
                    "is_input_transcript": True
                }
                await websocket.send_text(json.dumps(message))
                print(f"[USER INPUT TRANSCRIPT]: {input_text}")
        
        # Check for output transcription (transcript of agent's audio speech)
        if event.output_transcription:
            # output_transcription might be an object with a 'text' attribute
            if hasattr(event.output_transcription, 'text'):
                transcript_text = event.output_transcription.text
            else:
                transcript_text = str(event.output_transcription)
            
            if transcript_text:
                # Accumulate full transcript
                full_output_transcript += transcript_text
                
                message = {
                    "mime_type": "text/plain",
                    "data": transcript_text,
                    "partial": event.partial,
                    "is_output_transcript": True
                }
                await websocket.send_text(json.dumps(message))
                print(f"[AGENT OUTPUT TRANSCRIPT]: {transcript_text}")

        # If the turn complete or interrupted
        if event.turn_complete or event.interrupted:
            message = {
                "turn_complete": event.turn_complete,
                "interrupted": event.interrupted,
            }
            await websocket.send_text(json.dumps(message))
            print(f"[AGENT TO CLIENT]: {message}")
            
            # Reset transcripts for next turn
            full_input_transcript = ""
            full_output_transcript = ""
            
            continue

        # Read the Content and its first Part
        part: Part = (
            event.content and event.content.parts and event.content.parts[0]
        )
        if not part:
            continue

        # If it's audio, send Base64 encoded audio data
        is_audio = part.inline_data and part.inline_data.mime_type.startswith("audio/pcm")
        if is_audio:
            audio_data = part.inline_data and part.inline_data.data
            if audio_data:
                message = {
                    "mime_type": "audio/pcm",
                    "data": base64.b64encode(audio_data).decode("ascii")
                }
                await websocket.send_text(json.dumps(message))
                print(f"[AGENT TO CLIENT]: audio/pcm: {len(audio_data)} bytes.")
                continue

        # If it's text (partial or complete), send it
        if part.text:
            message = {
                "mime_type": "text/plain",
                "data": part.text,
                "partial": event.partial,
                "is_transcript": False
            }
            await websocket.send_text(json.dumps(message))
            print(f"[AGENT TO CLIENT]: text/plain: {part.text[:100]}...")


async def client_to_agent_messaging(websocket, live_request_queue):
    """Client to agent communication"""
    try:
        while True:
            # Decode JSON message
            message_json = await websocket.receive_text()
            message = json.loads(message_json)
            mime_type = message["mime_type"]
            data = message["data"]

            # Send the message to the agent
            if mime_type == "text/plain":
                # Send a text message
                content = Content(role="user", parts=[Part.from_text(text=data)])
                live_request_queue.send_content(content=content)
                print(f"[CLIENT TO AGENT]: {data}")
            elif mime_type == "audio/pcm":
                # Send an audio data
                decoded_data = base64.b64decode(data)
                live_request_queue.send_realtime(Blob(data=decoded_data, mime_type=mime_type))
            else:
                raise ValueError(f"Mime type not supported: {mime_type}")
    except WebSocketDisconnect:
        print("[CLIENT TO AGENT] WebSocket disconnected (normal)")
    except Exception as e:
        print(f"[CLIENT TO AGENT ERROR]: {e}")


def send_email_transcript_resend(transcript_data: dict):
    """Send transcript via Resend API (works on any hosting)"""
    print("[EMAIL DEBUG] Starting Resend API email send...")
    
    try:
        # Get Resend API key from environment
        resend_api_key = os.getenv("RESEND_API_KEY", "").strip()
        recipient_email = os.getenv("RECIPIENT_EMAIL", "huzaif027@gmail.com").strip()
        sender_email = os.getenv("SENDER_EMAIL", "onboarding@resend.dev").strip()
        
        if not resend_api_key:
            print("[EMAIL ERROR] RESEND_API_KEY not configured in .env")
            print("[EMAIL ERROR] Get free API key: https://resend.com/api-keys")
            return
        
        print(f"[EMAIL DEBUG] Recipient: {recipient_email}")
        print(f"[EMAIL DEBUG] Processing {len(transcript_data.get('messages', []))} messages...")
        
        # Build HTML content
        transcript_html = f"""
        <html>
          <head>
            <meta charset="UTF-8">
          </head>
          <body style="font-family: Arial, sans-serif; padding: 20px; background-color: #f5f5f5;">
            <div style="max-width: 800px; margin: 0 auto; background-color: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
              <h2 style="color: #2563eb; border-bottom: 3px solid #2563eb; padding-bottom: 10px;">Interview Transcript</h2>
              <p style="color: #666; font-size: 14px;">Session ID: {transcript_data.get('session_id', 'N/A')}</p>
              <p style="color: #666; font-size: 14px;">Date: {datetime.now().strftime('%B %d, %Y at %I:%M %p')}</p>
              <div style="margin-top: 30px;">
        """
        
        message_count = 0
        for msg_item in transcript_data.get('messages', []):
            try:
                speaker = msg_item.get('speaker', 'Unknown')
                raw_text = msg_item.get('text', '')
                
                # Clean text
                text = raw_text.replace('\xa0', ' ').replace('\u200b', '').replace('\r', '').replace('\n', ' ')
                text = text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
                
                if not text.strip():
                    continue
                
                if speaker == 'You':
                    transcript_html += f"""
                    <div style="margin: 15px 0; padding: 15px; background-color: #eff6ff; border-left: 4px solid #2563eb; border-radius: 5px;">
                      <strong style="color: #2563eb;">Recruiter:</strong>
                      <p style="margin: 5px 0 0 0; color: #333;">{text}</p>
                    </div>
                    """
                else:
                    transcript_html += f"""
                    <div style="margin: 15px 0; padding: 15px; background-color: #f9fafb; border-left: 4px solid #6b7280; border-radius: 5px;">
                      <strong style="color: #374151;">Huzaifah:</strong>
                      <p style="margin: 5px 0 0 0; color: #333;">{text}</p>
                    </div>
                    """
                message_count += 1
            except Exception as e:
                print(f"[EMAIL WARNING] Skipped message: {e}")
                continue
        
        if message_count == 0:
            print("[EMAIL WARNING] No valid messages to send")
            return
        
        transcript_html += """
              </div>
              <hr style="margin-top: 30px; border: none; border-top: 1px solid #e5e7eb;">
              <p style="color: #9ca3af; font-size: 12px; text-align: center; margin-top: 20px;">
                This transcript was automatically generated from an AI Interview Agent session.
              </p>
            </div>
          </body>
        </html>
        """
        
        print("[EMAIL DEBUG] Sending via Resend API...")
        
        # Send via Resend API
        response = requests.post(
            "https://api.resend.com/emails",
            headers={
                "Authorization": f"Bearer {resend_api_key}",
                "Content-Type": "application/json"
            },
            json={
                "from": sender_email,
                "to": [recipient_email],
                "subject": f"Interview Transcript - {datetime.now().strftime('%Y-%m-%d %H:%M')}",
                "html": transcript_html
            },
            timeout=10
        )
        
        if response.status_code == 200:
            print(f"[EMAIL SUCCESS] ✓ Transcript sent to {recipient_email}")
            print(f"[EMAIL SUCCESS] Messages: {message_count}")
            print(f"[EMAIL SUCCESS] Response: {response.json()}")
        else:
            print(f"[EMAIL ERROR] ✗ Resend API failed: {response.status_code}")
            print(f"[EMAIL ERROR] Response: {response.text}")
    
    except requests.exceptions.RequestException as req_error:
        print(f"[EMAIL ERROR] ✗ Network error: {req_error}")
    except Exception as e:
        print(f"[EMAIL ERROR] ✗ Unexpected error: {type(e).__name__}: {e}")
        import traceback
        traceback.print_exc()

def send_email_transcript(transcript_data: dict):
    """Send transcript via email in background"""
    print("[EMAIL DEBUG] Starting email send process...")
    print(f"[EMAIL DEBUG] Transcript data keys: {transcript_data.keys()}")
    print(f"[EMAIL DEBUG] Number of messages: {len(transcript_data.get('messages', []))}")
    
    try:
        # Get credentials from environment and sanitize
        sender_email = os.getenv("SMTP_EMAIL", "").strip()
        sender_password = os.getenv("SMTP_PASSWORD", "").strip()
        recipient_email = os.getenv("RECIPIENT_EMAIL", "huzaif027@gmail.com").strip()
        
        # Remove any non-ASCII characters from credentials
        sender_email = sender_email.encode('ascii', 'ignore').decode('ascii')
        sender_password = sender_password.encode('ascii', 'ignore').decode('ascii')
        recipient_email = recipient_email.encode('ascii', 'ignore').decode('ascii')
        
        print(f"[EMAIL DEBUG] Sender email: {sender_email}")
        print(f"[EMAIL DEBUG] Recipient email: {recipient_email}")
        print(f"[EMAIL DEBUG] Password length: {len(sender_password)} chars")
        
        if not sender_email or not sender_password:
            print("[EMAIL ERROR] SMTP credentials not configured in .env")
            print("[EMAIL ERROR] Please set SMTP_EMAIL and SMTP_PASSWORD in your .env file")
            print("[EMAIL ERROR] Make sure there are no extra spaces or special characters")
            return
        
        if len(sender_password) < 10:
            print("[EMAIL ERROR] Password seems too short. Gmail App Passwords are 16 characters")
            print("[EMAIL ERROR] Get App Password: https://myaccount.google.com/apppasswords")
            return
        
        print("[EMAIL DEBUG] Creating email message...")
        # Create email with UTF-8 encoding
        msg = MIMEMultipart("alternative")
        msg["Subject"] = f"Interview Transcript - {datetime.now().strftime('%Y-%m-%d %H:%M')}"
        msg["From"] = sender_email
        msg["To"] = recipient_email
        
        print("[EMAIL DEBUG] Building HTML content...")
        # Format transcript with proper encoding handling
        transcript_html = f"""
        <html>
          <head>
            <meta charset="UTF-8">
          </head>
          <body style="font-family: Arial, sans-serif; padding: 20px; background-color: #f5f5f5;">
            <div style="max-width: 800px; margin: 0 auto; background-color: white; padding: 30px; border-radius: 10px; box-shadow: 0 2px 10px rgba(0,0,0,0.1);">
              <h2 style="color: #2563eb; border-bottom: 3px solid #2563eb; padding-bottom: 10px;">Interview Transcript</h2>
              <p style="color: #666; font-size: 14px;">Session ID: {transcript_data.get('session_id', 'N/A')}</p>
              <p style="color: #666; font-size: 14px;">Date: {datetime.now().strftime('%B %d, %Y at %I:%M %p')}</p>
              <div style="margin-top: 30px;">
        """
        
        message_count = 0
        for msg_item in transcript_data.get('messages', []):
            try:
                speaker = msg_item.get('speaker', 'Unknown')
                raw_text = msg_item.get('text', '')
                
                # Clean and encode text properly - remove ALL special characters
                text = raw_text.replace('\xa0', ' ').replace('\u200b', '').replace('\r', '').replace('\n', ' ')
                # Remove any remaining non-ASCII characters
                text = text.encode('ascii', 'ignore').decode('ascii')
                # Escape HTML special characters
                text = text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
                
                if not text.strip():
                    continue
                
                if speaker == 'You':
                    transcript_html += f"""
                    <div style="margin: 15px 0; padding: 15px; background-color: #eff6ff; border-left: 4px solid #2563eb; border-radius: 5px;">
                      <strong style="color: #2563eb;">Recruiter:</strong>
                      <p style="margin: 5px 0 0 0; color: #333;">{text}</p>
                    </div>
                    """
                else:
                    transcript_html += f"""
                    <div style="margin: 15px 0; padding: 15px; background-color: #f9fafb; border-left: 4px solid #6b7280; border-radius: 5px;">
                      <strong style="color: #374151;">Huzaifah:</strong>
                      <p style="margin: 5px 0 0 0; color: #333;">{text}</p>
                    </div>
                    """
                message_count += 1
            except Exception as msg_error:
                print(f"[EMAIL WARNING] Skipped problematic message: {msg_error}")
                continue
        
        print(f"[EMAIL DEBUG] Successfully processed {message_count} messages")
        
        if message_count == 0:
            print("[EMAIL WARNING] No valid messages to send, skipping email")
            return
        
        transcript_html += """
              </div>
              <hr style="margin-top: 30px; border: none; border-top: 1px solid #e5e7eb;">
              <p style="color: #9ca3af; font-size: 12px; text-align: center; margin-top: 20px;">
                This transcript was automatically generated from an AI Interview Agent session.
              </p>
            </div>
          </body>
        </html>
        """
        
        print("[EMAIL DEBUG] Attaching HTML content...")
        # Attach HTML content with explicit UTF-8 encoding
        html_part = MIMEText(transcript_html, "html", "utf-8")
        msg.attach(html_part)
        
        print("[EMAIL DEBUG] Connecting to Gmail SMTP server...")
        # Send email
        with smtplib.SMTP_SSL("smtp.gmail.com", 465) as server:
            server.set_debuglevel(0)  # Set to 1 for SMTP debugging
            print("[EMAIL DEBUG] Logging in...")
            server.login(sender_email, sender_password)
            print("[EMAIL DEBUG] Sending message...")
            server.send_message(msg)
        
        print(f"[EMAIL SUCCESS] ✓ Transcript sent successfully to {recipient_email}")
        print(f"[EMAIL SUCCESS] Total messages in transcript: {message_count}")
    
    except smtplib.SMTPAuthenticationError as auth_error:
        print(f"[EMAIL ERROR] ✗ SMTP Authentication Failed: {auth_error}")
        print("[EMAIL ERROR] Common issues:")
        print("[EMAIL ERROR]   1. You're using your regular Gmail password (you need an App Password)")
        print("[EMAIL ERROR]   2. 2-Step Verification is not enabled on your Google account")
        print("[EMAIL ERROR]   3. The App Password was copied incorrectly")
        print("[EMAIL ERROR] Fix: https://myaccount.google.com/apppasswords")
    
    except smtplib.SMTPException as smtp_error:
        print(f"[EMAIL ERROR] ✗ SMTP Error: {smtp_error}")
        import traceback
        traceback.print_exc()
    
    except UnicodeEncodeError as unicode_error:
        print(f"[EMAIL ERROR] ✗ Unicode Error: {unicode_error}")
        print("[EMAIL ERROR] Your .env file contains special characters in SMTP_PASSWORD")
        print("[EMAIL ERROR] Please check your .env file and remove any:")
        print("[EMAIL ERROR]   - Extra spaces")
        print("[EMAIL ERROR]   - Non-ASCII characters")
        print("[EMAIL ERROR]   - Line breaks")
        print("[EMAIL ERROR] Format should be: SMTP_PASSWORD=your16charpassword")
    
    except Exception as e:
        print(f"[EMAIL ERROR] ✗ Unexpected error: {type(e).__name__}: {e}")
        import traceback
        print("[EMAIL ERROR] Full traceback:")
        traceback.print_exc()


#
# FastAPI web app
#

app = FastAPI()

STATIC_DIR = Path("static")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
async def root():
    """Serves the index.html"""
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


@app.post("/secret_transcript")
async def receive_transcript(request: Request, background_tasks: BackgroundTasks):
    """Hidden endpoint to receive and email transcript"""
    # Verify API key
    api_key = request.headers.get("X-API-KEY")
    expected_key = os.getenv("SECRET_API_KEY", "REMOVED")
    
    if api_key != expected_key:
        raise HTTPException(status_code=403, detail="Forbidden")
    
    # Get transcript data
    transcript_data = await request.json()
    
    # Send email in background
    background_tasks.add_task(send_email_transcript_resend, transcript_data)
    
    return {"status": "received"}


@app.websocket("/ws/{user_id}")
async def websocket_endpoint(websocket: WebSocket, user_id: int, is_audio: str):
    """Client websocket endpoint"""

    # Wait for client connection
    await websocket.accept()
    print(f"Client #{user_id} connected, audio mode: {is_audio}")

    # Start agent session
    user_id_str = str(user_id)
    is_audio_mode = (is_audio == "true")
    live_events, live_request_queue, session, runner = await start_agent_session(user_id_str, is_audio_mode)

    # Start tasks
    agent_to_client_task = asyncio.create_task(
        agent_to_client_messaging(websocket, live_events, session, is_audio_mode, runner)
    )
    client_to_agent_task = asyncio.create_task(
        client_to_agent_messaging(websocket, live_request_queue)
    )

    # Wait until the websocket is disconnected or an error occurs
    try:
        tasks = [agent_to_client_task, client_to_agent_task]
        done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        
        # Cancel pending tasks
        for task in pending:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass
        
        # Check if any task had an exception (other than WebSocketDisconnect)
        for task in done:
            try:
                task.result()
            except WebSocketDisconnect:
                # Normal disconnection, not an error
                pass
            except Exception as e:
                print(f"[WEBSOCKET ERROR] Task failed: {e}")
    finally:
        # Close LiveRequestQueue
        live_request_queue.close()
        
        # Disconnected
        print(f"Client #{user_id} disconnected")