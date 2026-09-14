package hub

import "sync"

type Hub struct {
	mu      sync.Mutex
	clients map[string]map[chan []byte]struct{}
}

func New() *Hub {
	return &Hub{clients: map[string]map[chan []byte]struct{}{}}
}

func (h *Hub) Subscribe(orgID string) (<-chan []byte, func()) {
	ch := make(chan []byte, 16)
	h.mu.Lock()
	if h.clients[orgID] == nil {
		h.clients[orgID] = map[chan []byte]struct{}{}
	}
	h.clients[orgID][ch] = struct{}{}
	h.mu.Unlock()
	return ch, func() {
		h.mu.Lock()
		delete(h.clients[orgID], ch)
		if len(h.clients[orgID]) == 0 {
			delete(h.clients, orgID)
		}
		h.mu.Unlock()
		close(ch)
	}
}

func (h *Hub) ConnectionCount() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	n := 0
	for _, set := range h.clients {
		n += len(set)
	}
	return n
}

func (h *Hub) Broadcast(orgID string, payload []byte) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	sent := 0
	for ch := range h.clients[orgID] {
		select {
		case ch <- payload:
			sent++
		default:
		}
	}
	return sent
}
