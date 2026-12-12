# Free Deployment Guide (Zero Credit Card): Turso + Render

This project is pre-configured to run for free on **Render** (Web Service) + **Turso** (Hosted SQLite), with **no credit card required** on either platform.

---

## Step 1: Create a Free Turso Database (Permanent SQLite, No Card)
1. Go to **https://turso.tech** and sign up with **GitHub** (no credit card needed).
2. Click **Create Database** (e.g. name it `medcare-pharmacy`).
3. Click **Create Token** (Read & Write) and copy both values:
   - `TURSO_DATABASE_URL` (looks like `libsql://medcare-pharmacy-yourname.turso.io`)
   - `TURSO_AUTH_TOKEN` (the long JWT token)

---

## Step 2: Push This Project to GitHub
From `C:\Users\ANGEL S\.gemini\antigravity\scratch\medical-store-system`:
```powershell
git init
git add .
git commit -m "Medical Store Management & POS Billing System"
git branch -M main
git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
git push -u origin main
```

---

## Step 3: Deploy on Render (Free, No Card)
1. Go to **https://render.com** and sign up with **GitHub** (no credit card needed).
2. Click **New +** -> **Blueprint** (or **Web Service**) and select your GitHub repository.
   - If using **Blueprint**, `render.yaml` automatically configures:
     - **Build Command:** `npm run install:all && npm run build`
     - **Start Command:** `npm start`
     - **Plan:** `Free`
     - **Health Check:** `/api/health`
3. When prompted for environment variables, paste your values from Step 1:
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
4. Click **Apply / Deploy**.
   - On first startup, the server automatically creates all tables in Turso and seeds the default Admin/Employee accounts and sample medicines.

---

## Step 4: Verify Live App
Once Render shows **Live**, open `https://<your-app-name>.onrender.com`:
- Check `https://<your-app-name>.onrender.com/api/health` -> should show `{"status":"ok","service":"medical-store-api","db":"turso"}`.
- Sign in with demo credentials (password `password123`) and change the Admin password right away in **My Profile**.

> **Note:** Render's free web tier sleeps after 15 minutes of inactivity (~20–40s wake-up on the first visit). Your Turso database remains permanently saved across all restarts and redeploys.
