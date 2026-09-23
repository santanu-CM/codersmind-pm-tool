package hub

import "testing"

func TestOrgAEventDoesNotReachOrgB(t *testing.T) {
	h := New()
	a, unsubA := h.Subscribe("org-a", "user-1")
	defer unsubA()
	b, unsubB := h.Subscribe("org-b", "user-2")
	defer unsubB()

	if n := h.Broadcast("org-a", []byte(`{"name":"task_updated","payload":{"orgId":"org-a"}}`)); n != 1 {
		t.Fatalf("sent=%d", n)
	}
	select {
	case got := <-a:
		if len(got) == 0 {
			t.Fatal("empty")
		}
	default:
		t.Fatal("org A should receive")
	}
	select {
	case <-b:
		t.Fatal("org B must not receive org A event")
	default:
	}
}

func TestPersonalEventOnlyReachesAssignee(t *testing.T) {
	h := New()
	assignee, unsub1 := h.Subscribe("org-a", "user-assignee")
	defer unsub1()
	other, unsub2 := h.Subscribe("org-a", "user-other")
	defer unsub2()

	payload := []byte(`{"name":"task_assigned","payload":{"orgId":"org-a","assigneeUserId":"user-assignee","email":"secret@example.com"}}`)
	if n := h.Broadcast("org-a", payload); n != 1 {
		t.Fatalf("sent=%d want 1", n)
	}
	select {
	case <-assignee:
	default:
		t.Fatal("assignee should receive")
	}
	select {
	case <-other:
		t.Fatal("non-assignee must not receive personal event")
	default:
	}
}

func TestDueDateReminderOnlyReachesAssignee(t *testing.T) {
	h := New()
	a, unsubA := h.Subscribe("org-a", "u1")
	defer unsubA()
	b, unsubB := h.Subscribe("org-a", "u2")
	defer unsubB()

	payload := []byte(`{"name":"due_date_reminder","payload":{"orgId":"org-a","assigneeUserId":"u2","email":"b@example.com"}}`)
	if n := h.Broadcast("org-a", payload); n != 1 {
		t.Fatalf("sent=%d", n)
	}
	select {
	case <-a:
		t.Fatal("u1 must not receive u2 reminder")
	default:
	}
	select {
	case <-b:
	default:
		t.Fatal("u2 should receive")
	}
}

func TestOrgWideStillReachesAllInOrg(t *testing.T) {
	h := New()
	a, unsubA := h.Subscribe("org-a", "u1")
	defer unsubA()
	b, unsubB := h.Subscribe("org-a", "u2")
	defer unsubB()

	if n := h.Broadcast("org-a", []byte(`{"name":"comment_added","payload":{"orgId":"org-a"}}`)); n != 2 {
		t.Fatalf("sent=%d want 2", n)
	}
	<-a
	<-b
}

// Same userId with two SSE tickets (Org A + Org B). Personal events for Org A
// must not leak to the Org B connection — multi-org membership is a real case.
func TestSameUserMultiOrgSSEScoping(t *testing.T) {
	h := New()
	const userID = "user-multi-org"

	connA, unsubA := h.Subscribe("org-a", userID)
	defer unsubA()
	connB, unsubB := h.Subscribe("org-b", userID)
	defer unsubB()

	payload := []byte(`{"name":"task_assigned","payload":{"orgId":"org-a","assigneeUserId":"user-multi-org","email":"same@example.com"}}`)
	if n := h.Broadcast("org-a", payload); n != 1 {
		t.Fatalf("sent=%d want 1 (only Org A connection)", n)
	}

	select {
	case got := <-connA:
		if len(got) == 0 {
			t.Fatal("Org A connection received empty payload")
		}
	default:
		t.Fatal("Org A connection (same user) must receive task_assigned for Org A")
	}

	select {
	case <-connB:
		t.Fatal("Org B connection (same userId, different org) must not receive Org A task_assigned")
	default:
	}
}
