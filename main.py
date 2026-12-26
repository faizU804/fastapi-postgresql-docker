from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException, Path as ApiPath, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import DateTime, Integer, String, create_engine, func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL must be set to connect to PostgreSQL.")

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
DATA_FILE = Path(__file__).with_name("students.json")


class Base(DeclarativeBase):
    pass


class StudentRecord(Base):
    __tablename__ = "student_records"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    name: Mapped[str] = mapped_column(String(50), nullable=False)
    age: Mapped[int] = mapped_column(Integer, nullable=False)
    course: Mapped[str] = mapped_column(String(50), nullable=False)
    marks: Mapped[int] = mapped_column(Integer, nullable=False)
    email: Mapped[str] = mapped_column(String, unique=True, nullable=False)


class MigrationMarker(Base):
    __tablename__ = "app_migrations"

    name: Mapped[str] = mapped_column(String(100), primary_key=True)
    completed_at: Mapped[object] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class Student(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    id: str = Field(..., min_length=1, max_length=20, examples=["S001"])
    name: str = Field(..., min_length=4, max_length=40)
    age: int = Field(..., gt=0, le=100)
    course: str = Field(..., min_length=2, max_length=50)
    marks: int = Field(..., ge=0, le=500)
    email: EmailStr

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        if not value.replace(" ", "").isalpha():
            raise ValueError("Name must contain only letters and spaces.")
        return " ".join(part.capitalize() for part in value.split())

    @field_validator("course")
    @classmethod
    def validate_course(cls, value):
        if not value.strip():
            raise ValueError("Course cannot be empty.")
        return value.strip()

    @property
    def grade(self):
        if self.marks >= 90:
            return "A+"
        if self.marks >= 70:
            return "B"
        if self.marks >= 60:
            return "C"
        return "F"

    def as_response(self):
        result = self.model_dump()
        result["grade"] = self.grade
        return result


class StudentCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    id: str = Field(..., min_length=1, max_length=20)
    name: str = Field(..., min_length=4, max_length=40)
    age: int = Field(..., gt=0, le=100)
    course: str = Field(..., min_length=2, max_length=50)
    marks: int = Field(..., ge=0, le=500)
    email: EmailStr

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        if not value.replace(" ", "").isalpha():
            raise ValueError("Name must contain only letters and spaces.")
        return " ".join(part.capitalize() for part in value.split())


class StudentUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: Optional[str] = Field(None, min_length=4, max_length=40)
    age: Optional[int] = Field(None, gt=0, le=100)
    course: Optional[str] = Field(None, min_length=2, max_length=50)
    marks: Optional[int] = Field(None, ge=0, le=500)
    email: Optional[EmailStr] = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value):
        if value is not None and not value.replace(" ", "").isalpha():
            raise ValueError("Name must contain only letters and spaces.")
        return " ".join(part.capitalize() for part in value.split()) if value else value


def initialize_database():
    Base.metadata.create_all(bind=engine)

    # Import the old JSON records once. Existing matching IDs are refreshed from
    # the JSON data so the app's records replace the earlier database demo row.
    with SessionLocal() as db:
        if db.get(MigrationMarker, "students_json_to_postgres_v1"):
            return

        if DATA_FILE.exists():
            try:
                data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
            except (json.JSONDecodeError, OSError) as exc:
                raise RuntimeError(f"Could not migrate students.json: {exc}") from exc

            if not isinstance(data, dict):
                raise RuntimeError("students.json must contain a JSON object.")

            for student_id, info in data.items():
                validated = Student(id=student_id, **info)
                record = db.get(StudentRecord, student_id)
                if record is None:
                    record = StudentRecord(id=validated.id)
                    db.add(record)
                record.name = validated.name
                record.age = validated.age
                record.course = validated.course
                record.marks = validated.marks
                record.email = str(validated.email)

        db.add(MigrationMarker(name="students_json_to_postgres_v1"))
        try:
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            raise RuntimeError(f"Could not migrate student records to PostgreSQL: {exc}") from exc


@asynccontextmanager
async def lifespan(app: FastAPI):
    initialize_database()
    yield


app = FastAPI(title="Student Management API", version="1.0.0", lifespan=lifespan)

# Allow the frontend development server to call this API.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:5500",
        "http://localhost:5500",
        "http://127.0.0.1:3000",
        "http://localhost:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    with SessionLocal() as db:
        yield db


def response_student(record: StudentRecord):
    try:
        student = Student(
            id=record.id,
            name=record.name,
            age=record.age,
            course=record.course,
            marks=record.marks,
            email=record.email,
        )
        return student.as_response()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Invalid data for {record.id}: {exc}") from exc


@app.get("/")
def greet():
    return {"title": "Student Management API", "status": "online"}


@app.get("/student")
def student_data(db: Session = Depends(get_db)):
    records = db.query(StudentRecord).order_by(StudentRecord.id).all()
    return [response_student(record) for record in records]


@app.get("/students/{student_id}")
def get_student(
    student_id: str = ApiPath(..., description="The ID of the student"),
    db: Session = Depends(get_db),
):
    record = db.get(StudentRecord, student_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Student '{student_id}' not found.")
    return response_student(record)


@app.get("/filter")
def filter_students(course: Optional[str] = Query(None), db: Session = Depends(get_db)):
    records = db.query(StudentRecord).all()
    return [
        response_student(record)
        for record in records
        if not course or record.course.casefold() == course.casefold()
    ]


@app.get("/sort")
def sort_students(
    sort_by: str = Query("name", pattern="^(marks|age|name)$"),
    order: str = Query("asc", pattern="^(asc|dsc)$"),
    db: Session = Depends(get_db),
):
    students = [response_student(record) for record in db.query(StudentRecord).all()]
    return sorted(
        students,
        key=lambda item: item[sort_by].casefold() if isinstance(item[sort_by], str) else item[sort_by],
        reverse=(order == "dsc"),
    )


@app.get("/paginate")
def paginate_students(
    page: int = Query(1, ge=1),
    limit: int = Query(8, ge=1, le=100),
    db: Session = Depends(get_db),
):
    query = db.query(StudentRecord).order_by(StudentRecord.id)
    total = query.count()
    records = query.offset((page - 1) * limit).limit(limit).all()
    return {
        "page": page,
        "limit": limit,
        "total_students": total,
        "total_pages": (total + limit - 1) // limit,
        "students": [response_student(record) for record in records],
    }


@app.post("/create", status_code=201)
def create_student(student: StudentCreate, db: Session = Depends(get_db)):
    if db.get(StudentRecord, student.id) is not None:
        raise HTTPException(status_code=409, detail=f"Student ID '{student.id}' already exists.")

    validated = Student(**student.model_dump())
    record = StudentRecord(**validated.model_dump())
    db.add(record)
    try:
        db.commit()
        db.refresh(record)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Student ID or email already exists.") from exc

    return {"message": "Student created successfully.", "student": response_student(record)}


@app.put("/update/{student_id}")
def update_student(
    student_update: StudentUpdate,
    student_id: str = ApiPath(..., description="The ID of the student"),
    db: Session = Depends(get_db),
):
    record = db.get(StudentRecord, student_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Student '{student_id}' not found.")

    changes = student_update.model_dump(exclude_unset=True, exclude_none=True)
    if not changes:
        raise HTTPException(status_code=400, detail="Provide at least one field to update.")

    merged = {
        "id": record.id,
        "name": record.name,
        "age": record.age,
        "course": record.course,
        "marks": record.marks,
        "email": record.email,
        **changes,
    }
    validated = Student(**merged)
    for field, value in validated.model_dump(exclude={"id"}).items():
        setattr(record, field, value)

    try:
        db.commit()
        db.refresh(record)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status_code=409, detail="Email already belongs to another student.") from exc

    return {"message": "Student updated successfully.", "student": response_student(record)}


@app.delete("/delete/{student_id}")
def delete_student(student_id: str = ApiPath(..., description="The ID of the student"), db: Session = Depends(get_db)):
    record = db.get(StudentRecord, student_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Student '{student_id}' not found.")
    db.delete(record)
    db.commit()
    return {"message": f"Student '{student_id}' deleted successfully."}
