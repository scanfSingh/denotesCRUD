package com.denotes.api.common;

import com.denotes.api.error.ApiException;
import java.util.Date;
import org.bson.types.ObjectId;

/** Shared helpers for ObjectId parsing and ISO date rendering. */
public final class Ids {

    private Ids() {}

    /** Parses a 24-hex id, else 400 "Invalid id". */
    public static ObjectId oid(String s) {
        if (s == null || !ObjectId.isValid(s)) {
            throw new ApiException(400, "Invalid id");
        }
        return new ObjectId(s);
    }

    /** ISO-8601 instant string for a BSON date, else null. */
    public static String iso(Object o) {
        return o instanceof Date dt ? dt.toInstant().toString() : null;
    }
}
