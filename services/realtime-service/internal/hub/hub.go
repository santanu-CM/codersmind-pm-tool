package hub

import (
	"encoding/json"
	"sync"
)

type client struct {
	orgID  string
	userID string
	ch     chan []byte
}

type Hub struct {
	mu      sync.Mutex
	clients map[chan []byte]*client
}

func New() *Hub {
	return &Hub{clients: map[chan []byte]*client{}}
}

func (h *Hub) Subscribe(orgID, userID string) (<-chan []byte, func()) {
	ch := make(chan []byte, 16)
	h.mu.Lock()
	h.clients[ch] = &client{orgID: orgID, userID: userID, ch: ch}
	h.mu.Unlock()
	return ch, func() {
		h.mu.Lock()
		delete(h.clients, ch)
		h.mu.Unlock()
		close(ch)
	}
}

func (h *Hub) ConnectionCount() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	return len(h.clients)
}

type envelopeMeta struct {
	Name    string `json:"name"`
	Payload struct {
		AssigneeUserID string `json:"assigneeUserId"`
	} `json:"payload"`
}

func isPersonalEvent(name string) bool {
	return name == "task_assigned" || name == "due_date_reminder"
}

// Broadcast delivers payload to org connections. Personal events
// (task_assigned, due_date_reminder) go only to the assignee.
func (h *Hub) Broadcast(orgID string, payload []byte) int {
	var meta envelopeMeta
	_ = json.Unmarshal(payload, &meta)

	h.mu.Lock()
	defer h.mu.Unlock()
	sent := 0
	for _, c := range h.clients {
		if c.orgID != orgID {
			continue
		}
		if isPersonalEvent(meta.Name) {
			if meta.Payload.AssigneeUserID == "" || c.userID != meta.Payload.AssigneeUserID {
				continue
			}
		}
		select {
		case c.ch <- payload:
			sent++
		default:
		}
	}
	return sent
}
