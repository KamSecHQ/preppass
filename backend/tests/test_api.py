from datetime import timedelta

from sqlalchemy import select

from app.models import CardState, ExamAttempt, Question
from app.routers.writing import count_words


def test_profile_roundtrip_and_validation(client):
    assert client.get("/api/profile").json()["onboarded"] is False
    body = {"name": " Ada ", "level": "B2", "exam_date": "2027-02-01", "daily_goal": 25, "onboarded": True}
    assert client.put("/api/profile", json=body).json()["name"] == "Ada"
    assert client.get("/api/profile").json()["exam_date"] == "2027-02-01"
    assert client.put("/api/profile", json={**body, "level": "C1"}).status_code == 422


def test_practice_hides_solution_then_explains(client):
    data = client.get("/api/questions", params={"topic_id": "ornek-konu"}).json()
    assert len(data["questions"]) == 2
    assert not {"correct", "blanks", "explanation_tr"} & set(data["questions"][0])
    result = client.post("/api/questions/ornek-coktan-secmeli/answer", json={"answer": ["A"]}).json()
    assert result["correct"] is False and result["correct_answer"] == ["B"] and result["explanation_tr"]
    result = client.post("/api/questions/ornek-bosluk/answer", json={"answer": ["a", "the"]}).json()
    assert result["correct"] is True
    wrong = client.get("/api/questions", params={"topic_id": "ornek-konu", "only_wrong": True}).json()
    assert [q["id"] for q in wrong["questions"]] == ["ornek-coktan-secmeli"]


def test_exam_questions_stay_out_of_practice(client):
    practice = client.get("/api/questions", params={"skill": "reading", "limit": 100}).json()["questions"]
    assert practice and not any(q["id"].startswith("d1-") for q in practice)
    assert client.post("/api/questions/d1-r-26/answer", json={"answer": ["A"]}).status_code == 403


def test_curriculum_has_fourteen_weeks(client):
    weeks = client.get("/api/curriculum").json()
    assert [(w["level"], w["week"]) for w in weeks] == [(lv, n) for lv in ("B1", "B2") for n in range(1, 8)]
    assert all(w["questions"] for w in weeks)


def test_spaced_repetition_flow(client, db):
    queue = client.get("/api/vocabulary/review", params={"list_id": "ornek-liste"}).json()
    card = queue["cards"][0]
    assert card["is_new"] and card["intervals"]["good"] == 1.0
    assert client.post(f"/api/vocabulary/review/{card['id']}", json={"rating": "good"}).json()["interval_days"] == 1.0
    assert client.get("/api/vocabulary/review", params={"list_id": "ornek-liste"}).json()["cards"] == []

    state = db.scalar(select(CardState))
    state.due_at -= timedelta(days=2)
    db.commit()
    card = client.get("/api/vocabulary/review", params={"list_id": "ornek-liste"}).json()["cards"][0]
    assert not card["is_new"] and card["intervals"]["good"] == 4.0
    client.post(f"/api/vocabulary/review/{card['id']}", json={"rating": "again"})
    db.refresh(state)
    assert (state.repetitions, state.lapses) == (0, 1)
    assert client.post("/api/vocabulary/review/yok", json={"rating": "good"}).status_code == 404


def test_writing_draft_submit_and_lock(client):
    task = client.get("/api/writing/tasks").json()[0]
    draft = client.post(f"/api/writing/tasks/{task['id']}/submissions", json={"text": "One two three."}).json()
    assert draft["status"] == "draft" and draft["word_count"] == 3
    url = f"/api/writing/submissions/{draft['id']}"
    final = {"text": "One two three four.", "status": "submitted", "seconds_spent": 60}
    assert client.put(url, json=final).json()["word_count"] == 4
    assert client.put(url, json={**final, "text": "changed"}).status_code == 409
    assert client.put(url, json={**final, "rubric_scores": {"grammar": 4}}).json()["rubric_scores"] == {"grammar": 4}
    assert client.put(url, json={**final, "rubric_scores": {"grammar": 9}}).status_code == 422


def test_word_count():
    assert count_words("It's a well-known fact — really , yes.") == 6
    assert count_words("  ") == 0


def test_speaking_draw_and_recording(client):
    drawn = client.get("/api/speaking/draw").json()
    assert len({c["theme"] for c in drawn}) == 2
    url = f"/api/speaking/cards/{drawn[0]['id']}/recordings"
    audio = {"file": ("a.webm", b"ses", "audio/webm;codecs=opus")}
    item = client.post(url, files=audio, data={"duration_seconds": 5}).json()
    assert client.get(f"/api/speaking/recordings/{item['id']}/audio").content == b"ses"
    scores = {"rubric_scores": {"fluency": 3}}
    assert client.put(f"/api/speaking/recordings/{item['id']}/scores", json=scores).status_code == 200
    assert client.post(url, files={"file": ("a.txt", b"x", "text/plain")}, data={"duration_seconds": 1}).status_code == 415
    assert client.delete(f"/api/speaking/recordings/{item['id']}").status_code == 204
    assert client.get(f"/api/speaking/recordings/{item['id']}/audio").status_code == 404


def test_full_exam(client, db):
    attempt = client.post("/api/exams/deneme-1/attempts").json()["id"]
    assert client.post("/api/exams/deneme-1/attempts").json()["id"] == attempt, "yarım deneme sürdürülür"
    url = f"/api/exams/attempts/{attempt}"
    state = client.get(url).json()
    assert 0 < state["seconds_left"] <= 70 * 60 and "review" not in state
    assert "explanation_tr" not in state["section"]["groups"][0]["questions"][0]

    first = [q["id"] for g in state["section"]["groups"] for q in g["questions"]]
    assert len(first) == 45
    answers = {i: [db.get(Question, i).correct] for i in first[:40]}
    answers["d1-l-46"] = ["A"]  # başka bölümün sorusu yok sayılır
    assert client.put(f"{url}/answers", json={"section_index": 0, "answers": answers}).status_code == 204
    state = client.post(f"{url}/next", json={"section_index": 0}).json()
    assert state["section_index"] == 1 and state["first_number"] == 46 and state["answers"] == {}
    assert client.post(f"{url}/next", json={"section_index": 0}).json()["section_index"] == 1, "çift tıklama"
    assert client.put(f"{url}/answers", json={"section_index": 0, "answers": {}}).status_code == 409

    client.post(f"{url}/next", json={"section_index": 1})
    body = {"section_index": 2, "writing": {"yaz-ekran-cocuk": "My essay text"}}
    assert client.put(f"{url}/answers", json=body).status_code == 204
    final = client.post(f"{url}/next", json={"section_index": 2}).json()
    assert final["finished"] and (final["result"]["correct"], final["result"]["total"]) == (40, 60)
    assert final["result"]["sections"][2]["words"] == 3
    assert len(client.get("/api/writing/submissions").json()) == 1
    progress = client.get("/api/progress").json()
    assert progress["last_exam"]["correct"] == 40 and progress["today"]["done"] == 40 and progress["streak"] == 1


def test_exam_section_closes_when_time_is_up(client, db):
    attempt = client.post("/api/exams/deneme-1/attempts").json()["id"]
    row = db.get(ExamAttempt, attempt)
    row.section_started_at -= timedelta(minutes=71)
    db.commit()
    url = f"/api/exams/attempts/{attempt}"
    assert client.put(f"{url}/answers", json={"section_index": 0, "answers": {}}).status_code == 409
    assert client.get(url).json()["section_index"] == 1
