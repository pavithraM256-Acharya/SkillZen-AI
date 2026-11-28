from contextlib import contextmanager
from typing import Iterator

import mysql.connector
from flask import current_app
from mysql.connector.abstracts import MySQLConnectionAbstract


@contextmanager
def get_db_connection() -> Iterator[MySQLConnectionAbstract]:
    connection = mysql.connector.connect(
        use_pure=True,
        **current_app.config["MYSQL_CONFIG"],
    )
    try:
        yield connection
    finally:
        connection.close()
