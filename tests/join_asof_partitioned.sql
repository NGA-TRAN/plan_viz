FilterExec: val@1 != a2 AND id@0 != character_length(val@1)
  AsOfJoinExec: on=[(grp = grp)], match=[ts >= ts], projection=[id@0, val@5]
    SortExec: expr=[grp@1 ASC, ts@2 ASC], preserve_partitioning=[true]
      RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1
        FilterExec: id@0 > 1
          DataSourceExec: partitions=1, partition_sizes=[1]
    SortExec: expr=[grp@0 ASC, ts@1 ASC], preserve_partitioning=[false]
      DataSourceExec: partitions=1, partition_sizes=[1]
