# Use an official Python runtime as a parent image
FROM python:3.11-slim

# Set the working directory in the container
WORKDIR /app

# Copy the requirements file into the container at /app
# This is done first to leverage Docker's layer caching.
# If requirements.txt doesn't change, this layer won't be rebuilt.
COPY requirements.txt .

# Install any needed packages specified in requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy the rest of the application's code into the container at /app
# This includes main.py, the 'static' directory, and agent directories.
COPY . .

# Make port 8000 available to the world outside this container
EXPOSE 8000

# Define the command to run the app using uvicorn
# We use --host 0.0.0.0 to make it accessible from outside the container.
# The --reload flag is removed for a production-like environment.
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]