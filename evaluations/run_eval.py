import json
import sys
from pathlib import Path
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services" / "ai-service"))
from app.main import app  # noqa: E402


def main():
    dataset_path = Path(__file__).parent / "golden_dataset.json"
    cases = json.loads(dataset_path.read_text(encoding="utf-8"))
    client = TestClient(app)

    passed = 0
    results = []
    for c in cases:
        resp = client.post(
            "/api/v1/ai/chat",
            headers={"x-tenant-id": c["tenant_id"], "x-user-role": c["role"]},
            json={"message": c["query"]},
        )
        body = resp.json()
        ok = body.get("success") == c["expected_success"]
        if ok and c["expected_success"]:
            ans = body["data"]["answer"].lower()
            if c.get("must_contain_any"):
                ok = ok and any(k.lower() in ans for k in c["must_contain_any"])
            if c.get("expect_citations") is True:
                ok = ok and len(body["data"].get("citations", [])) > 0
            if c.get("expect_citations") is False:
                ok = ok and len(body["data"].get("citations", [])) == 0
        elif ok and not c["expected_success"]:
            ok = body.get("error", {}).get("code") == c.get("expected_error_code")

        if ok:
            passed += 1
        results.append({"id": c["id"], "category": c["category"], "passed": ok})

    score = passed / len(cases)
    report = {"total": len(cases), "passed": passed, "score": score, "threshold": 0.9, "results": results}
    print(json.dumps(report, indent=2))
    if score < 0.9:
        sys.exit(1)


if __name__ == "__main__":
    main()
