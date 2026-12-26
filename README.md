# Orbit Student Management Dashboard

A responsive HTML/CSS/JavaScript dashboard connected to a FastAPI + JSON-file backend.

## Project files
- `index.html` — dashboard structure
- `style.css` — responsive premium styling and animations
- `app.js` — API calls, rendering, CRUD, filters, sorting and pagination
- `main.py` — corrected FastAPI backend
- `students.json` — sample student records

## 1. Install backend dependencies
Use Python 3.10+ (Pydantic v2 is required).

```bash
pip install fastapi uvicorn "pydantic[email]"
```

## 2. Start FastAPI
Open a terminal in this project folder:

```bash
uvicorn main:app --reload
```

API: http://127.0.0.1:8000  
Swagger docs: http://127.0.0.1:8000/docs

## 3. Run the frontend
Do not open `index.html` as a `file://` URL. Serve it locally.

Option A — VS Code Live Server:
- Open this folder in VS Code.
- Right-click `index.html`.
- Choose **Open with Live Server** (normally http://127.0.0.1:5500).

Option B — Python static server:
```bash
python -m http.server 5500
```
Then visit http://127.0.0.1:5500

If your FastAPI server uses another host or port, update `API_BASE` at the top of `app.js` and add the frontend origin to `allow_origins` in `main.py`.

## Update endpoint fixes
- `StudentUpdate.marks` now allows 0–500, matching `Student`.
- `StudentUpdate.name` now uses the same 4–40 character rule and name validation.
- `StudentUpdate.age` now allows 1–100, matching `Student`.
- Updates merge only supplied fields, ignore omitted fields, validate the complete merged student, and recalculate the computed grade.
- Duplicate IDs return HTTP 409; missing IDs return HTTP 404; empty update bodies return HTTP 400.
- CORS is enabled for common local frontend ports.

## API routes
- `GET /student`
- `GET /students/{student_id}`
- `GET /filter?course=Python`
- `GET /sort?sort_by=marks&order=dsc`
- `GET /paginate?page=1&limit=8`
- `POST /create`
- `PUT /update/{student_id}`
- `DELETE /delete/{student_id}`

Note: this is a learning/demo JSON-file application. For production or multiple concurrent users, use a database and authentication rather than a shared JSON file.
