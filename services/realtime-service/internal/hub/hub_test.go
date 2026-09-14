package hub

import "testing"

func TestOrgAEventDoesNotReachOrgB(t *testing.T) {
	h := New()
	a, unsubA := h.Subscribe("org-a")
	defer unsubA()
	b, unsubB := h.Subscribe("org-b")
	defer unsubB()

	if n := h.Broadcast("org-a", []byte(`{"name":"due_date_reminder","payload":{"orgId":"org-a"}}`)); n != 1 {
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
