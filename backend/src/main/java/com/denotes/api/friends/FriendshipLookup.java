package com.denotes.api.friends;

import org.bson.types.ObjectId;

/**
 * Read-only friendship check on {@code friendRequests}. An internal service method, not an endpoint: the caller id
 * always comes from the token, and only a boolean is returned, never the document. Slice S2 extends this package.
 */
public interface FriendshipLookup {

    /** True when an {@code accepted} friend request exists in either direction between the two users. */
    boolean areAcceptedFriends(ObjectId caller, ObjectId other);
}
