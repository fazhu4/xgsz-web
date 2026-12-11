package com.cows.website;

import org.springframework.stereotype.Component;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@Component
public class WebsiteThrottle {
    private static final int MAX_KEYS = 10000;
    private final Map<String,Deque<Long>> attempts=new LinkedHashMap<>(256, 0.75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String,Deque<Long>> eldest) {
            return size() > MAX_KEYS;
        }
    };
    public synchronized void check(String key,int maximum){
        long now=System.currentTimeMillis();
        long cutoff=now-600_000;
        var q=attempts.computeIfAbsent(key,k->new ArrayDeque<>());
        while(!q.isEmpty()&&q.peekFirst()<cutoff)q.removeFirst();
        if(q.size()>=maximum)throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS,"操作过于频繁，请10分钟后重试");
        q.addLast(now);
        if(attempts.size()>MAX_KEYS-64){
            attempts.entrySet().removeIf(e->{var d=e.getValue();while(!d.isEmpty()&&d.peekFirst()<cutoff)d.removeFirst();return d.isEmpty();});
        }
    }
}
