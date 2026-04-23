# create a folder
mkdir tracker-app

# create docker file
vim docker-compose.yml

```bash
services:
  db:
    image: postgres:15-alpine
    container_name: tracker-db
    environment:
      POSTGRES_USER: user
      POSTGRES_PASSWORD: password
      POSTGRES_DB: tracker_db
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
    restart: always

  server:
    image: explorehub101/tracker-server:latest
    container_name: tracker-server
    ports:
      - "5001:5001"
    depends_on:
      - db
    environment:
      - DB_HOST=db
    restart: always

  client:
    image: explorehub101/tracker-client:latest
    container_name: tracker-client
    # We force the host to 0.0.0.0 so it is accessible over the network
    command: npm run dev -- --host 0.0.0.0
    ports:
      - "5173:5173"
    restart: always

volumes:
  pgdata:
```

# Install Docker

```bash
sudo apt update
sudo apt install docker.io docker-compose -y
sudo usermod -aG docker $USER
# Log out and log back in to refresh permissions
```

# start the app

```bash
cd ~/tracker-app
docker-compose up -d
```
get the ip 

```bash
hostname -I
```
http://192.168.1.50:5173


#### windows 11

# using powershell:

```bash
cd ~\Desktop
mkdir tracker-app
cd tracker-app
# Create the docker-compose.yml file here using Notepad
```

# start the app:

```bash
docker-compose up -d
```

http://localhost:5173