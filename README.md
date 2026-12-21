# Bizora on Render
Build: pip install -r requirements.txt
Start: gunicorn server:app
Environment: DATABASE_URL (from Neon), SECRET_KEY (long random text)
Before real customers: limit login attempts, add password reset and backups.
