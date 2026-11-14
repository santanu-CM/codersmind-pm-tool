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

func TestDiscussionNotifyOnlyReachesRecipient(t *testing.T) {
	h := New()
	recipient, unsub1 := h.Subscribe("org-a", "user-recipient")
	defer unsub1()
	other, unsub2 := h.Subscribe("org-a", "user-other")
	defer unsub2()

	payload := []byte(`{"name":"discussion_notify","payload":{"orgId":"org-a","recipientUserId":"user-recipient","email":"r@example.com","reason":"mention"}}`)
	if n := h.Broadcast("org-a", payload); n != 1 {
		t.Fatalf("sent=%d want 1", n)
	}
	select {
	case <-recipient:
	default:
		t.Fatal("recipient should receive discussion_notify")
	}
	select {
	case <-other:
		t.Fatal("non-recipient must not receive discussion_notify")
	default:
	}
}

func TestPrivateDiscussionMessageAddedIsPersonal(t *testing.T) {
	h := New()
	participant, unsub1 := h.Subscribe("org-a", "user-participant")
	defer unsub1()
	admin, unsub2 := h.Subscribe("org-a", "user-admin")
	defer unsub2()
	outsider, unsub3 := h.Subscribe("org-a", "user-outsider")
	defer unsub3()

	payload := []byte(`{"name":"discussion_message_added","payload":{"orgId":"org-a","projectId":"p","discussionId":"d","messageId":"m","authorUserId":"user-participant","recipientUserId":"user-admin"}}`)
	if n := h.Broadcast("org-a", payload); n != 1 {
		t.Fatalf("sent=%d want 1", n)
	}
	select {
	case <-admin:
	default:
		t.Fatal("admin recipient should receive private discussion_message_added")
	}
	select {
	case <-participant:
		t.Fatal("a different user must not receive this personal page-sync event")
	default:
	}
	select {
	case <-outsider:
		t.Fatal("outsider must not receive private discussion_message_added")
	default:
	}
}

func TestPrivatePageSyncIsNotDuplicatedOnOneConnection(t *testing.T) {
	h := New()
	admin, unsub := h.Subscribe("org-a", "user-admin")
	defer unsub()

	payload := []byte(`{"name":"discussion_message_added","payload":{"orgId":"org-a","recipientUserId":"user-admin"}}`)
	if n := h.Broadcast("org-a", payload); n != 1 {
		t.Fatalf("sent=%d want 1", n)
	}
	if n := h.Broadcast("org-a", payload); n != 1 {
		t.Fatalf("second send=%d want 1 (one frame per broadcast, not a doubled delivery)", n)
	}
	got := 0
	for {
		select {
		case <-admin:
			got++
		default:
			if got != 2 {
				t.Fatalf("frames=%d want 2 (one per broadcast)", got)
			}
			return
		}
	}
}

func TestRecipientUserIdDoesNotChangeOtherEventRouting(t *testing.T) {
	h := New()
	assignee, unsub1 := h.Subscribe("org-a", "user-assignee")
	defer unsub1()
	other, unsub2 := h.Subscribe("org-a", "user-other")
	defer unsub2()

	// A stray recipientUserId must not turn an org-wide event into a personal one.
	orgWide := []byte(`{"name":"comment_added","payload":{"orgId":"org-a","recipientUserId":"user-assignee"}}`)
	if n := h.Broadcast("org-a", orgWide); n != 2 {
		t.Fatalf("comment_added sent=%d want 2", n)
	}
	<-assignee
	<-other

	// task_assigned still routes by assigneeUserId when recipientUserId names someone else.
	assigned := []byte(`{"name":"task_assigned","payload":{"orgId":"org-a","assigneeUserId":"user-assignee","recipientUserId":"user-other"}}`)
	if n := h.Broadcast("org-a", assigned); n != 1 {
		t.Fatalf("task_assigned sent=%d want 1", n)
	}
	select {
	case <-assignee:
	default:
		t.Fatal("assignee should receive task_assigned")
	}
	select {
	case <-other:
		t.Fatal("recipientUserId must not redirect task_assigned")
	default:
	}
}

func TestProofEventsAreOrgWideAndOrgScoped(t *testing.T) {
	h := New()
	a, unsubA := h.Subscribe("org-a", "u1")
	defer unsubA()
	b, unsubB := h.Subscribe("org-a", "u2")
	defer unsubB()
	other, unsubOther := h.Subscribe("org-b", "u1")
	defer unsubOther()

	for _, payload := range [][]byte{
		[]byte(`{"name":"proof_annotation_changed","payload":{"orgId":"org-a","projectId":"p","taskId":"t","attachmentId":"f","annotationId":"n","change":"created","actorUserId":"u1","recipientUserId":"u1"}}`),
		[]byte(`{"name":"proof_file_uploaded","payload":{"orgId":"org-a","projectId":"p","taskId":"t","attachmentId":"f","proofRootId":"f","version":1,"contentType":"image/png","uploadedByUserId":"u1"}}`),
	} {
		if n := h.Broadcast("org-a", payload); n != 2 {
			t.Fatalf("sent=%d want 2 (org-wide, stray recipientUserId ignored)", n)
		}
		<-a
		<-b
		select {
		case <-other:
			t.Fatal("org B must not receive org A proof events")
		default:
		}
	}
}

func TestPublicDiscussionMessageAddedStaysOrgWide(t *testing.T) {
	h := New()
	a, unsub1 := h.Subscribe("org-a", "user-a")
	defer unsub1()
	b, unsub2 := h.Subscribe("org-a", "user-b")
	defer unsub2()

	payload := []byte(`{"name":"discussion_message_added","payload":{"orgId":"org-a","projectId":"p","discussionId":"d","messageId":"m","authorUserId":"user-a"}}`)
	if n := h.Broadcast("org-a", payload); n != 2 {
		t.Fatalf("sent=%d want 2", n)
	}
	select {
	case <-a:
	default:
		t.Fatal("user-a should receive public discussion_message_added")
	}
	select {
	case <-b:
	default:
		t.Fatal("user-b should receive public discussion_message_added")
	}
}

func TestDiscussionProofEventsAreOrgWideAndOrgScoped(t *testing.T) {
	h := New()
	a, unsubA := h.Subscribe("org-a", "u1")
	defer unsubA()
	b, unsubB := h.Subscribe("org-a", "u2")
	defer unsubB()
	other, unsubOther := h.Subscribe("org-b", "u1")
	defer unsubOther()

	for _, payload := range [][]byte{
		[]byte(`{"name":"discussion_proof_annotation_changed","payload":{"orgId":"org-a","projectId":"p","discussionId":"d","attachmentId":"f","annotationId":"n","change":"created","actorUserId":"u1"}}`),
		[]byte(`{"name":"discussion_proof_file_uploaded","payload":{"orgId":"org-a","projectId":"p","discussionId":"d","attachmentId":"f","proofRootId":"f","version":2,"contentType":"image/png","uploadedByUserId":"u1"}}`),
	} {
		if n := h.Broadcast("org-a", payload); n != 2 {
			t.Fatalf("sent=%d want 2 (public discussion proof, stray recipientUserId ignored)", n)
		}
		<-a
		<-b
		select {
		case <-other:
			t.Fatal("org B must not receive org A discussion proof events")
		default:
		}
	}
}

func TestPrivateDiscussionProofEventsArePersonal(t *testing.T) {
	h := New()
	recipient, unsub1 := h.Subscribe("org-a", "user-recipient")
	defer unsub1()
	other, unsub2 := h.Subscribe("org-a", "user-other")
	defer unsub2()

	payload := []byte(`{"name":"discussion_proof_annotation_changed","payload":{"orgId":"org-a","projectId":"p","discussionId":"d","attachmentId":"f","annotationId":"n","change":"created","actorUserId":"user-recipient","recipientUserId":"user-recipient"}}`)
	if n := h.Broadcast("org-a", payload); n != 1 {
		t.Fatalf("sent=%d want 1", n)
	}
	select {
	case <-recipient:
	default:
		t.Fatal("recipient should receive private discussion_proof_annotation_changed")
	}
	select {
	case <-other:
		t.Fatal("non-recipient must not receive private discussion proof event")
	default:
	}
}
