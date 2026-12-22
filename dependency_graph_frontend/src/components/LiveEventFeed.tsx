interface LiveEventFeedProps {
  feed: string[];
}

export function LiveEventFeed({ feed }: LiveEventFeedProps) {
  return (
    <div className="panel-section">
      <h3>Live Event Feed</h3>
      <div className="feed-list">
        {feed.length === 0 ? (
          <div className="feed-item">Waiting for graph or failure events...</div>
        ) : (
          feed.map((item, idx) => (
            <div key={idx} className="feed-item">
              {item}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

