from contextlib import contextmanager
from typing import Iterator

from mysql.connector.abstracts import MySQLCursorAbstract


@contextmanager
def db_cursor(connection, *, dictionary: bool = False) -> Iterator[MySQLCursorAbstract]:
    cursor = connection.cursor(dictionary=dictionary)
    try:
        yield cursor
    finally:
        cursor.close()
