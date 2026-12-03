HashJoinExec: mode=Partitioned, join_type=Inner, on=[(range_key@0, range_key@0)], projection=[range_key@0, value@1, value@3]
  RepartitionExec: partitioning=Range([range_key@0 ASC], [(20), (30), (40), (50)], 5, max 6), input_partitions=3
    StreamingTableExec: partition_sizes=3, projection=[range_key, value], output_partitioning=Range([range_key@0 ASC], [(20), (40)], 3, max 6)
  RepartitionExec: partitioning=Range([range_key@0 ASC], [(20), (30), (40), (50)], 5, max 6), input_partitions=3
    StreamingTableExec: partition_sizes=3, projection=[range_key, value], output_partitioning=Range([range_key@0 ASC], [(20), (40)], 3, max 6)
