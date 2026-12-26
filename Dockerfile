#  start from a small computer that already has Python 3.14.5
FROM python:3.14.5

# work inside the /app folder

WORKDIR /app

# Install the packages first (Docker caches this step)

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# copy our code 
COPY . .

# start the API (0.0.0.0 = reachable from outside the container)
CMD ["uvicorn" , "main:app" , "--host" , "0.0.0.0" ,"--port" , "8000"]

