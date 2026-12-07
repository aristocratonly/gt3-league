Failed to run sql query: ERROR:  22P02: invalid input value for enum user_role: "team_owner"

LINE 29: update public.profiles set roles = array_remove(roles::text[], 'team_owner')::user_role[]
 where 'team_owner' = any(roles::text[]);

