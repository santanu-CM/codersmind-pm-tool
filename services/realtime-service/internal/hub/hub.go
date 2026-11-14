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
		AssigneeUserID  string `json:"assigneeUserId"`
		RecipientUserID string `json:"recipientUserId"`
	} `json:"payload"`
}

// personalTarget reports whether this event is delivered to one user.
// discussion_message_added is personal only when recipientUserId is set
// (private page sync). Public discussion_message_added stays org-wide.
func personalTarget(meta envelopeMeta) (string, bool) {
	switch meta.Name {
	case "task_assigned", "due_date_reminder":
		return meta.Payload.AssigneeUserID, true
	case "discussion_notify":
		return meta.Payload.RecipientUserID, true
	case "discussion_message_added":
		if meta.Payload.RecipientUserID != "" {
			return meta.Payload.RecipientUserID, true
		}
		return "", false
	case "discussion_proof_annotation_changed", "discussion_proof_file_uploaded":
		if meta.Payload.RecipientUserID != "" {
			return meta.Payload.RecipientUserID, true
		}
		return "", false
	default:
		return "", false
	}
}

// Broadcast delivers payload to org connections. Personal events go only to
// the matching user (assigneeUserId for task events; recipientUserId for
// discussion_notify and private discussion_message_added).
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
		if target, personal := personalTarget(meta); personal {
			if target == "" || c.userID != target {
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
